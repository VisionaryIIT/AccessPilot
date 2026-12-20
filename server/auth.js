import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { randomBytes, createHash } from "node:crypto";
import { User } from "./models/index.js";
const secret = process.env.JWT_SECRET || randomBytes(48);
const prod = process.env.NODE_ENV === "production";
const cookieName = prod ? "__Host-ap" : "ap_session";
const crossSite = prod && process.env.CROSS_SITE_COOKIE === "true";
const options = {
  httpOnly: true,
  secure: prod,
  sameSite: crossSite ? "none" : "strict",
  partitioned: crossSite,
  path: "/",
};
export function logout(req, res) {
  res.clearCookie(cookieName, options).sendStatus(204);
}
export async function identify(req, res, next) {
  const cookie = req.headers.cookie
    ?.split(/; */)
    .find((x) => x.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
  const token =
    cookie || req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] || "";
  if (
    !cookie &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      token,
    )
  ) {
    req.owner = createHash("sha256").update(token).digest("hex");
  } else {
    try {
      if (!cookie) throw Error();
      req.userId = jwt.verify(token, secret, { algorithms: ["HS256"] }).sub;
      req.owner = req.userId;
    } catch {
      res.clearCookie(cookieName, options);
      return res.status(401).json({ error: "Session expired. Sign in again." });
    }
  }
  next();
}
export async function auth(req, res) {
  const { email, password, name } = req.body || {};
  if (
    typeof email !== "string" ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    typeof password !== "string" ||
    password.length < 10 ||
    Buffer.byteLength(password) > 72
  )
    return res
      .status(400)
      .json({ error: "Use a valid email and 10–72 byte password." });
  const address = email.toLowerCase();
  let user;
  if (req.path.endsWith("register")) {
    user = await User.create({
      email: address,
      passwordHash: await bcrypt.hash(password, 12),
      name: String(name || address).slice(0, 100),
    });
  } else {
    user = await User.findOne({ email: address });
    if (
      !user?.passwordHash ||
      !(await bcrypt.compare(password, user.passwordHash))
    )
      return res.status(401).json({ error: "Invalid login." });
  }
  res
    .cookie(
      cookieName,
      jwt.sign({ sub: user.id }, secret, { expiresIn: "8h" }),
      { ...options, maxAge: 28800000 },
    )
    .json({ authenticated: true });
}
