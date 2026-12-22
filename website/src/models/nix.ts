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
 * The category of a function, shown as a badge in the search results.
 * NixOS sets keep their set name, so "nixos/utils" and "nixos/lib" stay apart.
 */
export function categoryOf(path: string[] | undefined): string | undefined {
  if (path?.[0] === "nixos" && path.length > 2) {
    return path.slice(0, 2).join("/");
  }
  return path?.[0];
}

export type NixosSet = {
  qualifiedPrefix: string;
  chipLabel: string;
  tooltip: string;
  usageMarkdown: (parts: string[]) => string;
};

const nixosSets: Record<string, NixosSet> = {
  utils: {
    qualifiedPrefix: "utils",
    chipLabel: "NixOS module argument",
    tooltip:
      'This function is not part of lib. NixOS passes it to modules as the "utils" argument. Outside of a NixOS module, build it yourself: import <nixpkgs/nixos/lib/utils.nix> { inherit lib config pkgs; }',
    usageMarkdown: (parts) => {
      const name = parts[parts.length - 1];
      const parent = ["utils", ...parts.slice(0, -1)].join(".");
      return `This function is not part of \`lib\`.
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
${["utils", ...parts].join(".")}
\`\`\`
`;
    },
  },
  lib: {
    qualifiedPrefix: "lib.nixos",
    chipLabel: "NixOS lib",
    tooltip:
      "This function is not part of the lib module argument. The nixpkgs flake has it in lib.nixos. Without flakes, import it: import <nixpkgs/nixos/lib> { }",
    usageMarkdown: (
      parts,
    ) => `This function is not part of the \`lib\` module argument.
NixOS modules cannot reach it through \`{ lib, ... }:\`.

In a flake, the \`nixpkgs\` input has it in lib.nixos:

\`\`\`nix
{
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  outputs = { nixpkgs, ... }: {
    # Use ${["nixpkgs.lib.nixos", ...parts].join(".")} here.
  };
}
\`\`\`

Without flakes, import it yourself:

\`\`\`nix
let
  nixosLib = import <nixpkgs/nixos/lib> { };
in
${["nixosLib", ...parts].join(".")}
\`\`\`
`,
  },
};

export function nixosSetOf(path: string[] | undefined): NixosSet | undefined {
  const key = path?.[0] === "nixos" ? path[1] : undefined;
  return key && Object.hasOwn(nixosSets, key) ? nixosSets[key] : undefined;
}

export function qualifiedName(path: string[]): string {
  const set = nixosSetOf(path);
  return set
    ? [set.qualifiedPrefix, ...path.slice(2)].join(".")
    : path.join(".");
}
