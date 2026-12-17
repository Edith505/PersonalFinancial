import {
  Router,
  type Request,
  type Response,
  type RequestHandler,
} from "express";
import { randomBytes } from "node:crypto";
import session from "express-session";
import memoryStore from "memorystore";
import { rateLimit } from "express-rate-limit";
import * as argon2 from "argon2";
import { z } from "zod";
import { env } from "../config/env.js";
import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { requestOwner } from "../services/currentUser.service.js";
import { initialOwner, digest } from "../services/owner.js";

declare module "express-session" {
  interface SessionData {
    identity?: { id: string; version: number; started: number };
  }
}

export const idleMs = 30 * 60_000;
export const absoluteMs = 12 * 60 * 60_000;
const Store = memoryStore(session);
const name = "fintrack.sid";
const cookie = { httpOnly: true, sameSite: "strict" as const, path: "/api" };
export const sessions = session({
  name,
  cookie: { ...cookie, secure: "auto", maxAge: idleMs },
  secret: randomBytes(48).toString("base64"),
  store: new Store({ max: 256, checkPeriod: 60_000, ttl: idleMs }),
  resave: false,
  rolling: true,
  saveUninitialized: false,
});

export const originGuard: RequestHandler = (req, _res, next) => {
  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    req.get("origin") !== env.FRONTEND_ORIGIN
  ) {
    return next(
      new AppError(403, "ORIGIN_REQUIRED", "Origine de la requête refusée."),
    );
  }
  next();
};

const limits = () =>
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      error: {
        code: "TRY_LATER",
        message: "Trop de tentatives. Réessayez dans 15 minutes.",
      },
    },
  });
const invalid = () =>
  new AppError(401, "LOGIN_FAILED", "Courriel ou mot de passe incorrect.");
const blocked = () =>
  new AppError(
    403,
    "SETUP_UNAVAILABLE",
    "Code invalide, expiré ou initialisation déjà effectuée.",
  );
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z
  .string()
  .max(256)
  .refine((v) => {
    const n = Array.from(v).length;
    return (
      n >= 15 &&
      n <= 128 &&
      !/^(.{1,12})\1+$/iu.test(v.trim()) &&
      v.trim().length > 0 &&
      !/^(password|motdepasse|1234567890|azerty|qwerty|fintrack)[\d!@#$%]*$/i.test(
        v,
      )
    );
  });
const login = z.strictObject({ email, password: z.string().min(1).max(256) });
const register = z.strictObject({
  email,
  password,
  code: z.string().trim().length(32),
  displayName: z.string().trim().min(1).max(100),
});
const hash = (value: string) =>
  argon2.hash(value, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
const fallback = hash(randomBytes(32).toString("base64"));

async function begin(req: Request, user: { id: string; authVersion: number }) {
  await new Promise<void>((resolve, reject) =>
    req.session.regenerate((e) => (e ? reject(e) : resolve())),
  );
  req.session.identity = {
    id: user.id,
    version: user.authVersion,
    started: Date.now(),
  };
  await new Promise<void>((resolve, reject) =>
    req.session.save((e) => (e ? reject(e) : resolve())),
  );
}
async function end(req: Request, res: Response) {
  await new Promise<void>((resolve, reject) =>
    req.session.destroy((e) => (e ? reject(e) : resolve())),
  );
  res.clearCookie(name, { ...cookie, secure: req.secure });
}
export function withinLifetime(started: number, now = Date.now()) {
  return started <= now && now - started < absoluteMs;
}
async function identity(req: Request, res: Response) {
  const data = req.session.identity;
  if (!data) return null;
  if (withinLifetime(data.started)) {
    const user = await prisma.user.findFirst({
      where: {
        id: data.id,
        authVersion: data.version,
        passwordHash: { not: null },
      },
      select: { id: true },
    });
    if (user) return user.id;
  }
  await end(req, res);
  return null;
}
export const requireUser: RequestHandler = async (req, res, next) => {
  const id = await identity(req, res);
  if (!id) throw new AppError(401, "AUTH_REQUIRED", "Connexion requise.");
  requestOwner.run(id, next);
};

export const auth = Router();
auth.get("/session", async (req, res) => {
  const id = await identity(req, res);
  res.json({
    authenticated: !!id,
    setupRequired: !id && !!(await initialOwner(prisma)),
    idleMs,
    absoluteMs,
    expiresAt: id ? req.session.identity!.started + absoluteMs : null,
  });
});
auth.post("/register", limits(), async (req, res) => {
  const result = register.safeParse(req.body);
  if (!result.success)
    throw new AppError(
      400,
      "INVALID_SETUP",
      "Vérifiez le code, le nom, le courriel et le mot de passe de 15 à 128 caractères.",
    );
  const { code, displayName, email, password } = result.data;
  const key = { id: 1, digest: digest(code) };
  if (
    !(await prisma.ownerSetup.findFirst({
      where: { ...key, expiresAt: { gt: new Date() } },
    }))
  )
    throw blocked();
  const passwordHash = await hash(password);
  const user = await prisma.$transaction(async (tx) => {
    const consumed = await tx.ownerSetup.deleteMany({
      where: { ...key, expiresAt: { gt: new Date() } },
    });
    if (!consumed.count) throw blocked();
    const id = await initialOwner(tx);
    if (!id) throw blocked();
    return tx.user.update({
      where: { id, passwordHash: null },
      data: { email, displayName, passwordHash, authVersion: { increment: 1 } },
      select: { id: true, authVersion: true },
    });
  });
  await begin(req, user);
  res.status(201).json({ ok: true });
});
auth.post("/login", limits(), async (req, res) => {
  const result = login.safeParse(req.body);
  if (!result.success) throw invalid();
  const user = await prisma.user.findUnique({
    where: { email: result.data.email },
    select: { id: true, passwordHash: true, authVersion: true },
  });
  const ok = await argon2.verify(
    user?.passwordHash ?? (await fallback),
    result.data.password,
  );
  if (!user?.passwordHash || !ok) throw invalid();
  await begin(req, user);
  res.json({ ok: true });
});
auth.post("/logout", async (req, res) => {
  await end(req, res);
  res.json({ ok: true });
});
auth.post("/password", requireUser, limits(), async (req, res) => {
  const result = z
    .strictObject({ current: z.string().min(1).max(256), password })
    .safeParse(req.body);
  if (!result.success || result.data.current === result.data.password)
    throw new AppError(
      400,
      "INVALID_PASSWORD",
      "Choisissez un nouveau mot de passe distinct de 15 à 128 caractères.",
    );
  const data = req.session.identity!;
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: data.id },
    select: { passwordHash: true },
  });
  if (
    !user.passwordHash ||
    !(await argon2.verify(user.passwordHash, result.data.current))
  )
    throw new AppError(
      400,
      "PASSWORD_REJECTED",
      "Mot de passe actuel incorrect.",
    );
  const changed = await prisma.user.updateMany({
    where: { id: data.id, authVersion: data.version },
    data: {
      passwordHash: await hash(result.data.password),
      authVersion: { increment: 1 },
    },
  });
  if (!changed.count) throw invalid();
  await end(req, res);
  res.json({ ok: true });
});
