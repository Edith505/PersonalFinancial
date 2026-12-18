import {backups,writeFence} from "./routes/backups.js";
import express from "express";
import { auth, sessions, originGuard, requireUser } from "./routes/auth.js";
import { management } from "./routes/management.js";
import { planning } from "./routes/planning.js";
import { reports } from "./routes/reports.js";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config/env.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { healthRouter } from "./routes/health.routes.js";
import { AppError } from "./utils/AppError.js";
import { accountRouter } from "./routes/account.routes.js";
import { categoryRouter } from "./routes/category.routes.js";
import { transactionRouter } from "./routes/transaction.routes.js";
import { transferRouter } from "./routes/transfer.routes.js";
import { dashboardRouter } from "./routes/dashboard.routes.js";
import { budgetRouter } from "./routes/budget.routes.js";
import { cardRouter } from "./routes/card.routes.js";
import { profileRouter } from "./routes/profile.routes.js";


export const app = express();

app.disable("x-powered-by");
app.set("json replacer", (_key:string,value:unknown)=>typeof value==="bigint"?value.toString():value);

app.use(
  helmet({
    strictTransportSecurity: false,
    contentSecurityPolicy: {
      directives: {
        upgradeInsecureRequests: null,
      },
    },
  }),
);

app.use(
  cors({
    origin(origin, callback) {
      if (origin === undefined || origin === env.FRONTEND_ORIGIN) {
        callback(null, true);
        return;
      }

      callback(
        new AppError(
          403,
          "ORIGIN_NOT_ALLOWED",
          "Cette origine n’est pas autorisée.",
        ),
      );
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
    credentials: false,
  }),
);

app.use((request, _response, next) => {
  if (!/^(127\.0\.0\.1|localhost)(:\d{1,5})?$/i.test(request.headers.host ?? "")) {
    return next(new AppError(403, "HOST_NOT_ALLOWED", "Hôte local requis."));
  }
  next();
});

app.use(express.json({ limit: "32kb" }));

app.use("/api", (_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  next();
});

app.get("/", (_request, response) => {
  response.json({
    message: "Personal Financial API is running.",
  });
});

app.use("/api/health", healthRouter);
app.use("/api", originGuard, sessions,writeFence);
app.use("/api/auth", auth);
app.use("/api", requireUser);
app.use("/api/backups",backups);
app.use("/api/accounts", accountRouter);
app.use("/api/categories", categoryRouter);
app.use("/api/transactions", transactionRouter);
app.use("/api/transfers", transferRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/budgets", budgetRouter);
app.use("/api/cards", cardRouter);
app.use("/api/profiles", profileRouter);
app.use("/api", management);
app.use("/api", planning);
app.use("/api/reports",reports);

app.use((_request, _response, next) => {
  next(
    new AppError(
      404,
      "ROUTE_NOT_FOUND",
      "La route demandée n’existe pas.",
    ),
  );
});

app.use(errorHandler);
