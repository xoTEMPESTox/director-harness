import { mergeConfig } from "vitest/config"

import viteConfig from "./vite.config.ts"

export default mergeConfig(viteConfig({ command: "serve", mode: "test" }), { test: { include: ["tests/unit/**/*.test.ts"] } })
