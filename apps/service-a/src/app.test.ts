import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

describe("service-a app", () => {
  it("responds to /hello", async () => {
    const app = buildApp();
    const response = await app.inject({ method: "GET", url: "/hello" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message: "hello from service-a", service: "service-a" });
  });

  it("returns a known user by id", async () => {
    const app = buildApp();
    const response = await app.inject({ method: "GET", url: "/users/u1" });
    expect(response.statusCode).toBe(200);
    expect(response.json().name).toBe("Ada Lovelace");
  });

  it("404s for an unknown user id", async () => {
    const app = buildApp();
    const response = await app.inject({ method: "GET", url: "/users/does-not-exist" });
    expect(response.statusCode).toBe(404);
  });
});
