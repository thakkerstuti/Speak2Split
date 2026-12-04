import { Router, Response } from "express";
import { AuthedRequest, requireAuth } from "../auth/auth.router";
import { assertMembership } from "../groups/groups.router";
import { validateObjectIdParams } from "../validation";
import { buildGroupRecap } from "./recap";

/** GET /recap/group/:groupId — the group's "Wrapped": totals and fun awards. Members only. */
export const recapRouter = Router();
recapRouter.use(requireAuth);
validateObjectIdParams(recapRouter, "groupId");

recapRouter.get("/group/:groupId", async (req: AuthedRequest, res: Response) => {
  if (!(await assertMembership(req.params.groupId, req.userId!))) {
    return res.status(403).json({ error: "Not a member of this group" });
  }
  const recap = await buildGroupRecap(req.params.groupId);
  if (!recap) return res.status(404).json({ error: "Group not found" });
  return res.json(recap);
});
