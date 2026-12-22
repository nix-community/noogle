import { builtinTypes } from "./data";
import type { Document } from "@/types/bindings/Document";

export type NixType =
  | "function"
  | "attrset"
  | "list"
  | "string"
  | "number"
  | "bool"
  | "path"
  | "never"
  | "any";

export const nixTypes: NixType[] = [
  "any",
  "attrset",
  "list",
  "string",
  "path",
  "bool",
  "never",
  "number",
];

const interpretToken = (token: string): NixType | undefined => {
  if (token === "[" || token === "]") {
    return "list";
  } else if (token === "{" || token === "}") {
    return "attrset";
  } else if (nixTypes.includes(token as NixType)) {
    return token as NixType;
  } else if (["int", "float", "double"].includes(token)) {
    return "number";
  } else if (["derivation", "package", "fileset"].includes(token)) {
    return "attrset";
  } else if (["storepath"].includes(token) || token.includes("path")) {
    return "path";
  } else if (["a", "b", "c", "d", "e"].includes(token)) {
    return "any";
  } else {
    return undefined;
  }
};

export function interpretType(
  fnName?: string,
  fnType?: string,
): { args: NixType[]; returns: NixType[] } {
  if (fnType) {
    let cleanType = fnType
      .replace(/\s/m, "")
      .replace(/([a-zA-Z'\d].*?::)/m, "");

    const tokens = cleanType
      .split(/(::|->|\[|\]|\{|\}|\(|\))/gm)
      .filter(Boolean)
      .map((s) => s.toLowerCase().trim());

    const lastArrowIdx = tokens.lastIndexOf("->");

    if (lastArrowIdx) {
      // Function has at least on return value

      const returnValueTokens = tokens.slice(lastArrowIdx + 1);
      const argsValueTokens = tokens.slice(0, lastArrowIdx);

      const returns = returnValueTokens
        .map(interpretToken)
        .filter(Boolean)
        .filter((e, i, s) => s.indexOf(e) === i) as NixType[];

      const args = argsValueTokens
        .map(interpretToken)
        .filter(Boolean)
        .filter((e, i, s) => s.indexOf(e) === i) as NixType[];

      return { args: [...args, "any"], returns: [...returns, "any"] };
    }
  }
  return { args: ["any"], returns: ["any"] };
}

/**
 * Find the type of a function that is a builtin or by looking at its builtins aliases
 */
export function findType(item: Document): string | undefined {
  if (item.meta.is_primop && !item.meta.signature && item.meta.aliases) {
    for (const alias of item.meta.aliases) {
      const type = findTypeByPath(alias);
      if (type) {
        return type;
      }
    }
  }

  return findTypeByPath(item.meta.path);
}

/**
 * Find the type of a builtins.* function by looking at its path.
 * Noogle has a hand-crafted list of builtin types that cannot be retrieved otherwise.
 */
export function findTypeByPath(path: string[]): string | undefined {
  if (path.length === 2 && path[0] === "builtins") {
    const fallbackType = builtinTypes[path[1]];
    return fallbackType?.fn_type;
  }
  return undefined;
}

/**
 * NixOS passes `nixos/lib/utils.nix` to modules as the `utils` argument.
 * These functions are not part of `lib`.
 */
export function isNixosUtils(path: string[] | undefined): boolean {
  return path?.[0] === "nixos" && path?.[1] === "utils";
}

/**
 * The category of a function, shown as a badge in the search results.
 * NixOS sets keep their set name, so "nixos/utils" and "nixos/lib" stay apart.
 */
export function categoryOf(path: string[] | undefined): string | undefined {
  if (path?.[0] === "nixos" && path.length > 2) {
    return path.slice(0, 2).join("/");
  }
  return path?.[0];
}

/**
 * The name that users type in Nix code.
 * "nixos" only groups the NixOS sets in noogle, so the name drops it.
 * Example: ["nixos", "utils", "escapeSystemdPath"] -> "utils.escapeSystemdPath"
 */
export function qualifiedName(path: string[]): string {
  return (path[0] === "nixos" ? path.slice(1) : path).join(".");
}

/**
 * Markdown that shows how to get a nixos.utils function.
 * The heading gets the id "usage".
 */
export function nixosUtilsUsage(path: string[]): string {
  const parts = path.slice(1);
  const name = parts[parts.length - 1];
  const parent = parts.slice(0, -1).join(".");
  return `## Usage

This function is not part of \`lib\`.
NixOS passes it to modules as the \`utils\` argument.

In a NixOS module:

\`\`\`nix
{ utils, ... }:
let
  inherit (${parent}) ${name};
in
{
  # Use ${name} here.
}
\`\`\`

Outside of a NixOS module, import it yourself.
\`config\` must be a NixOS configuration.

\`\`\`nix
let
  utils = import <nixpkgs/nixos/lib/utils.nix> { inherit lib config pkgs; };
in
${parts.join(".")}
\`\`\`
`;
}

export const nixosUtilsHint =
  'This function is not part of lib. NixOS passes it to modules as the "utils" argument. Outside of a NixOS module, build it yourself: import <nixpkgs/nixos/lib/utils.nix> { inherit lib config pkgs; }';
