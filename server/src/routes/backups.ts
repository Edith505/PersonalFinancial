import express, { type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { randomBytes, createHmac } from "node:crypto";
import * as argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { parse } from "./management.js";
import {
  backup,
  derive,
  folder,
  source,
  inspect,
  limit,
} from "../services/backup.js";

let writers = 0,
  restoring = false;
export const writeFence: RequestHandler = (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const restore =
    req.path.toLowerCase().replace(/\/$/, "") === "/backups/restore";
  if (restoring || (restore && writers))
    return next(
      new AppError(
        409,
        "BUSY",
        "Une modification est en cours. Réessayez dans un instant.",
      ),
    );
  writers++;
  if (restore) restoring = true;
  res.once("close", () => {
    writers--;
    if (restore) restoring = false;
  });
  next();
};

export const backups = express.Router();
const proofKey = randomBytes(32);
type Secret = Awaited<ReturnType<typeof derive>>;
let job:
  | {
      timer: NodeJS.Timeout;
      secret: Secret;
      hours: number;
      id: string;
      last: string;
      error: boolean;
    }
  | undefined;
function stop() {
  if (job) {
    clearInterval(job.timer);
    job.secret.key.fill(0);
    job = undefined;
  }
}
function status(id: string) {
  const current = job?.id === id ? job : undefined;
  return {
    source,
    folder,
    hours: current?.hours ?? 0,
    last: current?.last,
    error: current?.error ?? false,
  };
}
backups.get("/", (req, res) => {
  res.json(status(req.session.identity!.id));
});
const phrase = z
  .string()
  .max(256)
  .refine((v) => v.trim().length >= 16);
const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("create"), phrase }),
  z.strictObject({
    op: z.literal("auto"),
    phrase,
    hours: z.union([z.literal(1), z.literal(6), z.literal(24)]),
  }),
  z.strictObject({ op: z.literal("stop") }),
]);
backups.use(
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    skipSuccessfulRequests: true,
    message: {
      error: { message: "Trop de tentatives. Réessayez dans 15 minutes." },
    },
  }),
);
backups.post("/", async (req, res) => {
  const { id, version } = req.session.identity!;
  const v = parse(command, req.body);
  if (v.op === "stop") {
    if (job?.id === id) stop();
    res.json(status(id));
    return;
  }
  const key = await derive(v.phrase);
  try {
    const name = backup(id, version, key, v.op === "auto");
    if (v.op === "auto") {
      stop();
      const timer = setInterval(() => {
        if (!job || job.secret !== key) return;
        try {
          job.last = backup(id, version, key, true);
          job.error = false;
        } catch (e) {
          if (e instanceof AppError && e.code === "BACKUP_OWNER") stop();
          else job.error = true;
          console.error("Échec de la sauvegarde automatique FinTrack.");
        }
      }, v.hours * 3600000);
      timer.unref();
      job = {
        id,
        timer,
        secret: key,
        hours: v.hours,
        last: name,
        error: false,
      };
    }
    res.json({ ...status(id), name });
  } finally {
    if (job?.secret !== key) key.key.fill(0);
  }
});
const archive = z.string().min(66).max(limit);
const body = express.json({
  type: "application/vnd.fintrack+json",
  limit: limit + 4096,
  inflate: false,
});
function proof(session: string, file: string) {
  return createHmac("sha256", proofKey)
    .update(session)
    .update(file)
    .digest("hex");
}
backups.post("/verify", body, async (req, res) => {
  const { id, version } = req.session.identity!;
  const v = parse(z.strictObject({ archive, phrase }), req.body);
  const result = await inspect(id, version, v.archive, v.phrase, false);
  res.json({ ...result, proof: proof(req.sessionID, v.archive) });
});
backups.post("/restore", body, async (req, res) => {
  const { id, version } = req.session.identity!;
  const v = parse(
    z.strictObject({
      archive,
      phrase,
      password: z.string().min(1).max(256),
      proof: z.string().length(64),
      confirmation: z.literal("RESTAURER"),
    }),
    req.body,
  );
  if (v.proof !== proof(req.sessionID, v.archive))
    throw new AppError(
      409,
      "VERIFY_REQUIRED",
      "Vérifiez à nouveau le fichier.",
    );
  const user = await prisma.user.findUniqueOrThrow({
    where: { id },
    select: { passwordHash: true },
  });
  if (
    !user.passwordHash ||
    !(await argon2.verify(user.passwordHash, v.password))
  )
    throw new AppError(
      403,
      "PASSWORD_REJECTED",
      "Mot de passe du compte incorrect.",
    );
  const result = await inspect(id, version, v.archive, v.phrase, true);
  stop();
  res.json(result);
});
