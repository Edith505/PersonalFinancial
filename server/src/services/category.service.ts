import { prisma } from "../config/database.js";
import { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../utils/AppError.js";
import type {
  CreateCategoryInput,
  ListCategoriesQuery,
} from "../validators/category.validator.js";

const categorySelect = {
  subCategories: {
    select: { id: true, name: true, isActive: true },
    orderBy: { name: "asc" },
  },
  id: true,
  name: true,
  type: true,
  isActive: true,
} satisfies Prisma.CategorySelect;

export async function listCategories(
  userId: string,
  query: ListCategoriesQuery,
) {
  const where: Prisma.CategoryWhereInput = {
    userId,
    ...(query.type ? { type: query.type } : {}),
  };

  return prisma.$transaction(async (tx) => {
    const total = await tx.category.count({ where });

    const items = await tx.category.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: categorySelect,
    });

    return {
      items,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  });
}

export async function createCategory(
  userId: string,
  input: CreateCategoryInput,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const category = await tx.category.create({
        data: {
          userId,
          name: input.name,
          type: input.type,
          isActive: true,
        },
        select: categorySelect,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: "CREATE",
          entityType: "CATEGORY",
          entityId: category.id,
        },
      });

      return category;
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError(
        409,
        "CATEGORY_ALREADY_EXISTS",
        "Une catégorie de ce type porte déjà ce nom.",
      );
    }

    throw error;
  }
}

export async function saveSubCategory(
  userId: string,
  categoryId: string,
  input: { id?: string; name: string; isActive: boolean },
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const parent = await tx.category.findFirst({
        where: { id: categoryId, userId, isActive: true },
      });
      if (!parent)
        throw new AppError(
          404,
          "CATEGORY_NOT_FOUND",
          "Catégorie indisponible.",
        );
      const fields = { name: input.name, isActive: input.isActive };
      const select = { id: true, name: true, isActive: true };
      const result = input.id
        ? await tx.subCategory.update({
            where: {
              userId_categoryId_id: { userId, categoryId, id: input.id },
            },
            data: fields,
            select,
          })
        : await tx.subCategory.create({
            data: { userId, categoryId, ...fields },
            select,
          });
      await tx.auditLog.create({
        data: {
          userId,
          action: input.id ? "UPDATE" : "CREATE",
          entityType: "SUB_CATEGORY",
          entityId: result.id,
        },
      });
      return result;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002")
        throw new AppError(
          409,
          "DUPLICATE_SUBCATEGORY",
          "Ce nom existe déjà dans cette catégorie.",
        );
      if (error.code === "P2025")
        throw new AppError(
          404,
          "SUBCATEGORY_NOT_FOUND",
          "Sous-catégorie indisponible.",
        );
    }
    throw error;
  }
}

export async function checkSubCategory(
  tx: Prisma.TransactionClient,
  userId: string,
  categoryId: string,
  id?: string | null,
) {
  if (!id) return;
  const match = await tx.subCategory.findFirst({
    where: { id, userId, categoryId, isActive: true },
    select: { id: true },
  });
  if (!match)
    throw new AppError(
      409,
      "INVALID_SUBCATEGORY",
      "Sous-catégorie inactive ou incompatible avec la catégorie.",
    );
}
