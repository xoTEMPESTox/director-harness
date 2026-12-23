import { mergeConfig } from "vitest/config"

import viteConfig from "./vite.config.ts"

export default mergeConfig(viteConfig, { test: { include: ["tests/unit/**/*.test.ts"] } })
