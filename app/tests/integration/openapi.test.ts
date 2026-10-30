import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildOpenApiDocument, ENDPOINTS } from "@/shared/http/openapi";

const API_DIR = path.resolve(__dirname, "../../src/app/api/v1");

/** Every exported HTTP method of every route file under /api/v1. */
function routeMethods(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name === "route.ts") {
        const route = path.relative(API_DIR, dir).split(path.sep).join("/").replace(/\[(\w+)\]/g, "{$1}");
        const src = readFileSync(full, "utf8");
        for (const m of src.matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b/g)) {
          out.push(`${m[1].toLowerCase()} /${route}`);
        }
      }
    }
  };
  walk(API_DIR);
  return out.sort();
}

describe("OpenAPI document", () => {
  it("documents exactly the routes that exist", () => {
    const documented = ENDPOINTS.map((e) => `${e.method} ${e.path}`).sort();
    expect(documented).toEqual(routeMethods());
  });

  it("builds a valid-looking OpenAPI 3 document with request schemas", () => {
    const doc = buildOpenApiDocument("http://localhost:3000");
    expect(doc.openapi).toBe("3.0.3");
    const createPatient = doc.paths["/patients"].post as { requestBody: { content: Record<string, { schema: { properties: object } }> } };
    expect(Object.keys(createPatient.requestBody.content["application/json"].schema.properties)).toEqual(
      expect.arrayContaining(["patient", "owners", "confirmNew"]),
    );
    const login = doc.paths["/auth/login"].post as { security: unknown[] };
    expect(login.security).toEqual([]);
  });
});
