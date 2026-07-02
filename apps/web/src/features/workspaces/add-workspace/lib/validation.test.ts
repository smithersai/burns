import { describe, expect, it } from "bun:test"

import {
  isAbsolutePath,
  slugifyWorkspaceName,
  validateLocalPath,
  validateRepositoryUrl,
  validateSmithersUrl,
  validateTargetFolder,
  validateWorkspaceName,
} from "./validation"

describe("add workspace validation helpers", () => {
  it("slugifies workspace names and keeps a stable fallback", () => {
    expect(slugifyWorkspaceName("  Burns Production Repo  ")).toBe("burns-production-repo")
    expect(slugifyWorkspaceName("!!!")).toBe("workspace")
  })

  it("detects unix, Windows drive, and UNC absolute paths", () => {
    expect(isAbsolutePath("/Users/example/repo")).toBe(true)
    expect(isAbsolutePath("C:\\Users\\example\\repo")).toBe(true)
    expect(isAbsolutePath("\\\\server\\share\\repo")).toBe(true)
    expect(isAbsolutePath("relative/repo")).toBe(false)
  })

  it("validates workspace names and local repository paths", () => {
    expect(validateWorkspaceName("Burns")).toBeNull()
    expect(validateWorkspaceName("   ")).toBe("Workspace title is required.")
    expect(validateLocalPath("/tmp/repo")).toBeNull()
    expect(validateLocalPath("repo")).toBe("Repository path must be an absolute path.")
    expect(validateLocalPath(" ")).toBe("Repository path is required.")
  })

  it("accepts common git URL formats and rejects invalid repository URLs", () => {
    expect(validateRepositoryUrl("https://github.com/openai/burns.git")).toBeNull()
    expect(validateRepositoryUrl("git@github.com:openai/burns.git")).toBeNull()
    expect(validateRepositoryUrl("ssh://git@example.com/openai/burns.git")).toBeNull()
    expect(validateRepositoryUrl("ftp://example.com/repo.git")).toBe(
      "Enter a valid git URL (HTTPS, SSH, or git protocol)."
    )
    expect(validateRepositoryUrl(" ")).toBe("Repository URL is required.")
  })

  it("requires relative target folders without parent traversal", () => {
    expect(validateTargetFolder("burns/repo")).toBeNull()
    expect(validateTargetFolder("/tmp/repo")).toBe("Target folder must be relative to workspace root.")
    expect(validateTargetFolder("burns/../repo")).toBe("Target folder cannot contain '..' segments.")
    expect(validateTargetFolder(" ")).toBe("Target folder is required.")
  })

  it("validates Smithers base URLs for self-managed workspaces", () => {
    expect(validateSmithersUrl("http://localhost:7331")).toBeNull()
    expect(validateSmithersUrl("https://smithers.example.com")).toBeNull()
    expect(validateSmithersUrl("ws://smithers.example.com")).toBe(
      "Smithers URL must use http or https."
    )
    expect(validateSmithersUrl("not a url")).toBe("Smithers URL must be a valid absolute URL.")
    expect(validateSmithersUrl(" ")).toBe("Smithers URL is required.")
  })
})
