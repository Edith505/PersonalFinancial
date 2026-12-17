import { AsyncLocalStorage } from "node:async_hooks";
import { AppError } from "../utils/AppError.js";

// Une identité par requête, même lorsque plusieurs utilisateurs accèdent à l’API.
export const requestOwner = new AsyncLocalStorage<string>();

export async function getCurrentUserId(): Promise<string> {
  const id = requestOwner.getStore();
  if (!id) throw new AppError(401, "AUTH_REQUIRED", "Connexion requise.");
  return id;
}
