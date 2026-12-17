import { z } from "zod";
import { getCurrentUserId } from "../services/currentUser.service.js";
import { saveSubCategory } from "../services/category.service.js";
import { AppError } from "../utils/AppError.js";
import { Router } from "express";
import {
  createCategoryController,
  listCategoriesController,
} from "../controllers/category.controller.js";

export const categoryRouter = Router();

categoryRouter.get("/", listCategoriesController);
categoryRouter.post("/", createCategoryController);

const subCategoryBody = z.strictObject({
  name: z.string().trim().normalize().min(1).max(100),
  isActive: z.boolean().default(true),
});
categoryRouter.post("/:categoryId/subcategories", async (req, res) => {
  const data = subCategoryBody.safeParse(req.body);
  if (!data.success)
    throw new AppError(
      400,
      "INVALID_SUBCATEGORY",
      "Vérifiez le nom de la sous-catégorie.",
    );
  res
    .status(201)
    .json({
      item: await saveSubCategory(
        await getCurrentUserId(),
        req.params.categoryId,
        data.data,
      ),
    });
});
categoryRouter.patch("/:categoryId/subcategories/:id", async (req, res) => {
  const data = subCategoryBody.required().safeParse(req.body);
  if (!data.success || typeof req.body.isActive !== "boolean")
    throw new AppError(
      400,
      "INVALID_SUBCATEGORY",
      "Vérifiez le nom et le statut.",
    );
  res.json({
    item: await saveSubCategory(
      await getCurrentUserId(),
      req.params.categoryId,
      { ...data.data, id: req.params.id },
    ),
  });
});
