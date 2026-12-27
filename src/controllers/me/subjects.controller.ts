import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import {
  getSubjectsCache,
  setSubjectsCache,
} from "@/services/subject";

export const getSubjects: RequestHandler = async (_req, res) => {
  const cached = await getSubjectsCache();
  if (cached !== null) {
    res.json({ data: cached });
    return;
  }

  const subjects = await prisma.subject.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      icon: true,
      color: true,
    },
    orderBy: {
      name: "asc",
    },
  });

  await setSubjectsCache(subjects);
  res.json({ data: subjects });
};

export const getSubjectsForMe = getSubjects;
