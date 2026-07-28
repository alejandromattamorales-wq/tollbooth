import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

describe("service-b app", () => {
  it("responds to /hello", async () => {
    const app = buildApp();
    const response = await app.inject({ method: "GET", url: "/hello" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message: "hello from service-b", service: "service-b" });
  });

  it("returns a known order by id", async () => {
    const app = buildApp();
    const response = await app.inject({ method: "GET", url: "/orders/o1" });
    expect(response.statusCode).toBe(200);
    expect(response.json().item).toBe("Mechanical keyboard");
  });

  it("404s for an unknown order id", async () => {
    const app = buildApp();
    const response = await app.inject({ method: "GET", url: "/orders/does-not-exist" });
    expect(response.statusCode).toBe(404);
  });
});
