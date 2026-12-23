export { cn } from "cn"

/** "Rooftop Chase!" -> "rooftop-chase", the id format the backend accepts. */
export const slugify = (text: string) =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "-")
    .replace(/^-+|-+$/g, "")
