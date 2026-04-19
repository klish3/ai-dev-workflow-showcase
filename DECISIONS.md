# Decisions

1. **Docs Framework:** We selected **Astro Starlight** over MkDocs Material. Starlight is built on Astro which is a modern JS/TS ecosystem tool. Because our prompt-library and bots run heavily on Node and TS ecosystem, keeping the documentation generator in the same ecosystem (JavaScript/npm/pnpm) simplifies dependency management, allows sharing `tsconfig.json` configurations natively, and lowers the barrier for frontend engineers to contribute to the docs site compared to requiring a Python environment for MkDocs.

2. **Zod Usage:** We use `zod` to strictly define inputs and outputs. Given the inherent unreliability of LLM outputs, defining structural bounds using JSON schema (via Zod inference) offers the single biggest leap toward reliability.

3. **ts-morph for `Any-Sentinel`:** We use `ts-morph` rather than Babel or standard TypeScript Compiler API. `ts-morph` provides an ergonomic, object-oriented API over the TS compiler which drastically reduces the scaffolding required to crawl ASTs and find adjacent token scope lines.

4. **Component Audit Hook Strategy:** Executed as a pre-commit hook mapping `runA11yAudit` to TSX files. The decision to enforce severity filtering (`high` or `critical` blocks) is born out of standard risk profiles; warning on `low` gives developers gradual remediation paths without abruptly blocking CI. 
