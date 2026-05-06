import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { User } from "../models/User";
import { CollegeProfile } from "../models/CollegeProfile";
import { CollegePortal } from "../models/CollegePortal";
import { CollegeStudent } from "../models/CollegeStudent";
import { CampusDrive } from "../models/CampusDrive";
import { Job } from "../models/Job";
import { RecruiterProfile } from "../models/RecruiterProfile";
import { env } from "../config/env";
import { authenticate } from "../middleware/auth";
import { AuthRequest } from "../types";

const router = Router();

// ─── Auth schemas ─────────────────────────────────────────────────────────────

const CollegeRegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  name: z.string().min(1).max(255),
  institutionName: z.string().min(1).max(255),
  institutionType: z.enum(["engineering", "medical", "arts", "science", "management", "polytechnic", "other"]),
  location: z.string().min(1),
  affiliationId: z.string().optional(),
  website: z.string().url().optional().or(z.literal("")),
  departments: z.array(z.string()).optional(),
  studentCount: z.number().int().min(0).optional(),
});

const CollegeLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const CollegeProfileUpdateSchema = z.object({
  institutionName: z.string().min(1).max(255).optional(),
  institutionType: z.enum(["engineering", "medical", "arts", "science", "management", "polytechnic", "other"]).optional(),
  location: z.string().min(1).optional(),
  affiliationId: z.string().optional(),
  website: z.string().url().optional().or(z.literal("")),
  departments: z.array(z.string()).optional(),
  studentCount: z.number().int().min(0).optional(),
});

// ─── Legacy CollegePortal schemas ─────────────────────────────────────────────

const LegacyRegisterSchema = z.object({
  name: z.string().min(1),
  city: z.string().min(1),
  state: z.string().min(1),
  contact_email: z.string().email(),
  contact_name: z.string().min(1),
  tier: z.enum(["tier1", "tier2", "tier3"]).default("tier2"),
  student_count: z.number().int().min(1).optional(),
});

const RequirementSchema = z.object({
  role: z.string().min(1),
  count: z.number().int().min(1),
  skills: z.array(z.string()).min(1),
  min_cgpa: z.number().min(0).max(10).optional(),
  branch: z.string().optional(),
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function signToken(userId: string, email: string): string {
  return jwt.sign({ sub: userId, email, role: "college" }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as unknown as number,
  });
}

function userOut(user: { _id: unknown; email: string; name?: string; isPro: boolean; role: string; createdAt: Date }) {
  return {
    id: user._id,
    email: user.email,
    name: user.name ?? null,
    is_pro: user.isPro,
    role: user.role,
    created_at: user.createdAt,
  };
}

// ─── Auth routes ──────────────────────────────────────────────────────────────

// POST /api/college/register
router.post("/register", async (req: Request, res: Response) => {
  const parsed = CollegeRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors });
    return;
  }

  const { email, password, name, institutionName, institutionType, location, affiliationId, website, departments, studentCount } =
    parsed.data;

  const existing = await User.findOne({ email });
  if (existing) {
    res.status(409).json({ detail: "An account with this email already exists." });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({ email, name, passwordHash, role: "college" });

  const profile = await CollegeProfile.create({
    userId: user._id,
    institutionName,
    institutionType,
    location,
    affiliationId: affiliationId ?? undefined,
    website: website ?? undefined,
    departments: departments ?? [],
    studentCount: studentCount ?? 0,
  });

  res.status(201).json({
    access_token: signToken(String(user._id), user.email),
    user: userOut(user),
    profile,
  });
});

// POST /api/college/login
router.post("/login", async (req: Request, res: Response) => {
  const parsed = CollegeLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors });
    return;
  }

  const { email, password } = parsed.data;

  const user = await User.findOne({ email });
  if (!user || !user.isActive) {
    res.status(401).json({ detail: "Invalid email or password." });
    return;
  }

  if (user.role !== "college") {
    res.status(403).json({ detail: "This account is not registered as a college account." });
    return;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ detail: "Invalid email or password." });
    return;
  }

  const profile = await CollegeProfile.findOne({ userId: user._id });

  res.json({
    access_token: signToken(String(user._id), user.email),
    user: userOut(user),
    profile,
  });
});

// GET /api/college/me
router.get("/me", authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub);
  if (!user) {
    res.status(404).json({ detail: "User not found." });
    return;
  }

  if (user.role !== "college") {
    res.status(403).json({ detail: "Access denied." });
    return;
  }

  const profile = await CollegeProfile.findOne({ userId: user._id });

  res.json({ user: userOut(user), profile });
});

// PATCH /api/college/profile
router.patch("/profile", authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = CollegeProfileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors });
    return;
  }

  const user = await User.findById(req.user!.sub);
  if (!user || user.role !== "college") {
    res.status(403).json({ detail: "Access denied." });
    return;
  }

  const profile = await CollegeProfile.findOneAndUpdate({ userId: user._id }, { $set: parsed.data }, { new: true, runValidators: true });

  if (!profile) {
    res.status(404).json({ detail: "College profile not found." });
    return;
  }

  res.json({ profile });
});

// ─── Legacy CollegePortal routes ──────────────────────────────────────────────

// GET /api/college/list
router.get("/list", async (_req, res: Response) => {
  const colleges = await CollegePortal.find({ isActive: true, isVerified: true })
    .select("-contactEmail -adminUserId")
    .sort({ tier: 1, name: 1 });
  res.json(colleges);
});

// POST /api/college/portal/register
router.post("/portal/register", authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = LegacyRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors });
    return;
  }

  const d = parsed.data;
  const college = await CollegePortal.create({
    name: d.name,
    city: d.city,
    state: d.state,
    contactEmail: d.contact_email,
    contactName: d.contact_name,
    tier: d.tier,
    studentCount: d.student_count ?? 0,
    adminUserId: req.user!.sub,
  });

  res.status(201).json({
    id: college._id,
    name: college.name,
    message: "Registration submitted. Our team will verify within 48 hours.",
  });
});

// POST /api/college/:id/requirements
router.post("/:id/requirements", authenticate, async (req: AuthRequest, res: Response) => {
  const parsed = RequirementSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors });
    return;
  }

  const college = await CollegePortal.findOne({ _id: req.params.id, adminUserId: req.user!.sub });
  if (!college) {
    res.status(404).json({ detail: "College not found or unauthorized." });
    return;
  }

  const d = parsed.data;
  college.requirements.push({
    role: d.role,
    count: d.count,
    skills: d.skills,
    minCGPA: d.min_cgpa,
    branch: d.branch,
  });
  await college.save();

  res.json({ requirements: college.requirements });
});

// GET /api/college/:id
// router.get("/:id", async (req, res: Response) => {
//   try {
//     console.log("Received request for college details with ID:", req.params.id); // Debug log
//     const college = await CollegePortal.findById(req.params.id).select("-contactEmail -adminUserId");
//     if (!college) {
//       res.status(404).json({ detail: "College not found." });
//       return;
//     }
//     res.json(college);
//   } catch (error) {
//     console.log("error", error);
//   }
// });

// ─── College student management ───────────────────────────────────────────────

async function getCollegeProfile(userId: string) {
  return CollegeProfile.findOne({ userId });
}

const StudentSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  rollNumber: z.string().optional(),
  department: z.string().optional(),
  graduationYear: z.number().int().optional(),
  cgpa: z.number().min(0).max(10).optional(),
  skills: z.array(z.string()).optional().default([]),
});

const StudentsBulkSchema = z.object({
  students: z.array(StudentSchema).min(1).max(500),
});

// POST /api/college/students — add single student
router.post("/students", authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub);
  if (!user || user.role !== "college") {
    res.status(403).json({ detail: "College account required." });
    return;
  }

  const profile = await getCollegeProfile(String(user._id));
  if (!profile) {
    res.status(404).json({ detail: "College profile not found." });
    return;
  }

  const parsed = StudentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors });
    return;
  }

  const student = await CollegeStudent.create({ ...parsed.data, collegeId: profile._id });
  res.status(201).json(student);
});

// POST /api/college/students/bulk — bulk import students
router.post("/students/bulk", authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub);
  if (!user || user.role !== "college") {
    res.status(403).json({ detail: "College account required." });
    return;
  }

  const profile = await getCollegeProfile(String(user._id));
  if (!profile) {
    res.status(404).json({ detail: "College profile not found." });
    return;
  }

  const parsed = StudentsBulkSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ detail: parsed.error.flatten().fieldErrors });
    return;
  }

  const docs = parsed.data.students.map((s) => ({ ...s, collegeId: profile._id }));

  // Upsert by email+collegeId to avoid duplicates
  const ops = docs.map((d) => ({
    updateOne: {
      filter: { collegeId: profile._id, email: d.email },
      update: { $set: d },
      upsert: true,
    },
  }));

  const result = await CollegeStudent.bulkWrite(ops);
  res.json({ inserted: result.upsertedCount, updated: result.modifiedCount });
});

// GET /api/college/students
router.get("/students", authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub);
  if (!user || user.role !== "college") {
    res.status(403).json({ detail: "College account required." });
    return;
  }

  const profile = await getCollegeProfile(String(user._id));
  if (!profile) {
    res.status(404).json({ detail: "College profile not found." });
    return;
  }

  const { dept, placed, page = "1", limit = "20" } = req.query as Record<string, string>;
  const filter: Record<string, unknown> = { collegeId: profile._id };
  if (dept) filter.department = new RegExp(dept, "i");
  if (placed !== undefined) filter.isPlaced = placed === "true";

  const pageNum = Math.max(1, Number(page));
  const limitNum = Math.min(100, Number(limit));
  const skip = (pageNum - 1) * limitNum;

  const [students, total] = await Promise.all([
    CollegeStudent.find(filter).sort({ name: 1 }).skip(skip).limit(limitNum),
    CollegeStudent.countDocuments(filter),
  ]);

  res.json({ students, total, page: pageNum, pages: Math.ceil(total / limitNum) });
});

// GET /api/college/students/ats-overview
router.get("/students/ats-overview", authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub);
  if (!user || user.role !== "college") {
    res.status(403).json({ detail: "College account required." });
    return;
  }

  const profile = await getCollegeProfile(String(user._id));
  if (!profile) {
    res.status(404).json({ detail: "College profile not found." });
    return;
  }

  const students = await CollegeStudent.find({ collegeId: profile._id }).select("atsScore department isPlaced");

  const total = students.length;
  const withScore = students.filter((s) => s.atsScore != null);
  const avgScore = withScore.length > 0 ? Math.round(withScore.reduce((a, s) => a + (s.atsScore ?? 0), 0) / withScore.length) : 0;
  const placed = students.filter((s) => s.isPlaced).length;

  const distribution = { excellent: 0, good: 0, average: 0, poor: 0 };
  for (const s of withScore) {
    const sc = s.atsScore ?? 0;
    if (sc >= 80) distribution.excellent++;
    else if (sc >= 60) distribution.good++;
    else if (sc >= 40) distribution.average++;
    else distribution.poor++;
  }

  const deptMap: Record<string, { count: number; totalScore: number }> = {};
  for (const s of withScore) {
    const dept = s.department ?? "Unknown";
    if (!deptMap[dept]) deptMap[dept] = { count: 0, totalScore: 0 };
    deptMap[dept].count++;
    deptMap[dept].totalScore += s.atsScore ?? 0;
  }
  const byDepartment = Object.entries(deptMap).map(([dept, v]) => ({
    dept,
    count: v.count,
    avgScore: Math.round(v.totalScore / v.count),
  }));

  res.json({ total, avgScore, placed, placementRate: total > 0 ? Math.round((placed / total) * 100) : 0, distribution, byDepartment });
});

// DELETE /api/college/students/:id
router.delete("/students/:id", authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub);
  if (!user || user.role !== "college") {
    res.status(403).json({ detail: "College account required." });
    return;
  }

  const profile = await getCollegeProfile(String(user._id));
  if (!profile) {
    res.status(404).json({ detail: "College profile not found." });
    return;
  }

  const s = await CollegeStudent.findOneAndDelete({ _id: req.params.id, collegeId: profile._id });
  if (!s) {
    res.status(404).json({ detail: "Student not found." });
    return;
  }
  res.json({ deleted: true });
});

// ─── Campus drives for colleges ───────────────────────────────────────────────

// GET /api/college/drives — drives targeting this college
router.get("/drives", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    console.log("Received request for college drives with query:", req.query); // Debug log
    console.log("Authenticated user ID:", req.user?.sub); // Debug log
    const user = await User.findById(req.user!.sub);

    // console.log(user);
    if (!user || user.role !== "college") {
      res.status(403).json({ detail: "College account required." });
      return;
    }

    const profile = await getCollegeProfile(String(user._id));
    if (!profile) {
      res.status(404).json({ detail: "College profile not found." });
      return;
    }

    console.log("profile", profile);

    const { status } = req.query as Record<string, string>;
    const filter: Record<string, unknown> = { collegeId: profile._id };
    if (status) filter.status = status;

    console.log("filter", filter);

    const drives = await CampusDrive.find(filter).sort({ scheduledDate: 1 });
    console.log("drives", drives);

    res.json(drives);
  } catch (error) {
    console.log("error", error);
    res.status(500).json({ detail: "Failed to load drives." });
  }
});

// ─── Company discovery for colleges ──────────────────────────────────────────

// GET /api/college/companies — businesses that have posted jobs or drives
router.get("/companies", authenticate, async (req: AuthRequest, res: Response) => {
  const user = await User.findById(req.user!.sub);
  if (!user || user.role !== "college") {
    res.status(403).json({ detail: "College account required." });
    return;
  }

  // Aggregate distinct company names from active jobs posted by businesses
  const jobCompanies = await Job.aggregate([
    { $match: { source: "business", isActive: true } },
    { $group: { _id: "$company", jobCount: { $sum: 1 }, postedBy: { $first: "$postedBy" } } },
    { $sort: { jobCount: -1 } },
    { $limit: 50 },
  ]);

  // Get recruiter profiles for richer info
  const userIds = jobCompanies.map((c) => c.postedBy).filter(Boolean);
  const profiles = await RecruiterProfile.find({ userId: { $in: userIds } }).select("userId company designation industry website");

  const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));

  const companies = jobCompanies.map((c) => {
    const profile = profileMap.get(String(c.postedBy));
    return {
      company: c._id,
      jobCount: c.jobCount,
      industry: profile?.industry ?? null,
      website: profile?.website ?? null,
    };
  });

  res.json(companies);
});

export default router;
