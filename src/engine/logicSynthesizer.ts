import { snapToGrid } from "./symbols";
import type { CircuitComponent, Wire } from "../types/circuit";

export interface SynthesizeLogicSuccess {
  ok: true;
  components: CircuitComponent[];
  wires: Wire[];
  variables: string[];
  normalizedExpr: string;
}

export interface SynthesizeLogicError {
  ok: false;
  error: string;
}

export type SynthesizeLogicResult = SynthesizeLogicSuccess | SynthesizeLogicError;

type TokenKind =
  | "IDENT"
  | "CONST"
  | "NOT_PRE"
  | "NOT_POST"
  | "AND"
  | "OR"
  | "XOR"
  | "NAND"
  | "NOR"
  | "XNOR"
  | "LPAREN"
  | "RPAREN";

interface Token {
  kind: TokenKind;
  value: string;
  pos: number;
}

type AstNode =
  | { kind: "const"; value: 0 | 1 }
  | { kind: "var"; name: string }
  | { kind: "not"; child: AstNode }
  | { kind: "bin"; op: "and" | "or" | "xor" | "nand" | "nor" | "xnor"; left: AstNode; right: AstNode };

function tokenize(raw: string): { ok: true; tokens: Token[] } | { ok: false; error: string } {
  const tokens: Token[] = [];
  let i = 0;

  while (i < raw.length) {
    const ch = raw[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === "(") {
      tokens.push({ kind: "LPAREN", value: "(", pos: i });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "RPAREN", value: ")", pos: i });
      i++;
      continue;
    }
    if (ch === "!" || ch === "~" || ch === "¬") {
      tokens.push({ kind: "NOT_PRE", value: "!", pos: i });
      i++;
      continue;
    }
    if (ch === "'" || ch === "′" || ch === "’") {
      tokens.push({ kind: "NOT_POST", value: "'", pos: i });
      i++;
      continue;
    }
    if (ch === "+" || ch === "∨") {
      tokens.push({ kind: "OR", value: "+", pos: i });
      i++;
      continue;
    }
    if (ch === "|") {
      if (raw[i + 1] === "|") i++;
      tokens.push({ kind: "OR", value: "+", pos: i });
      i++;
      continue;
    }
    if (ch === "^" || ch === "⊕") {
      tokens.push({ kind: "XOR", value: "^", pos: i });
      i++;
      continue;
    }
    if (ch === "*" || ch === "·" || ch === "•" || ch === "⋅" || ch === "∧") {
      tokens.push({ kind: "AND", value: "*", pos: i });
      i++;
      continue;
    }
    if (ch === "&") {
      if (raw[i + 1] === "&") i++;
      tokens.push({ kind: "AND", value: "*", pos: i });
      i++;
      continue;
    }
    if (ch === "0" || ch === "1") {
      tokens.push({ kind: "CONST", value: ch, pos: i });
      i++;
      continue;
    }

    if (/[A-Za-z]/.test(ch)) {
      const start = i;
      i++;
      while (i < raw.length && /[A-Za-z0-9_]/.test(raw[i])) {
        i++;
      }
      const word = raw.slice(start, i);
      const upper = word.toUpperCase();
      if (upper === "AND") {
        tokens.push({ kind: "AND", value: "AND", pos: start });
      } else if (upper === "OR") {
        tokens.push({ kind: "OR", value: "OR", pos: start });
      } else if (upper === "XOR") {
        tokens.push({ kind: "XOR", value: "XOR", pos: start });
      } else if (upper === "NAND") {
        tokens.push({ kind: "NAND", value: "NAND", pos: start });
      } else if (upper === "NOR") {
        tokens.push({ kind: "NOR", value: "NOR", pos: start });
      } else if (upper === "XNOR") {
        tokens.push({ kind: "XNOR", value: "XNOR", pos: start });
      } else if (upper === "NOT") {
        tokens.push({ kind: "NOT_PRE", value: "NOT", pos: start });
      } else if (
        word.length > 1 &&
        !/[0-9_]/.test(word) &&
        tokens.length === 0 &&
        /^[A-Za-z]+$/.test(word)
      ) {
        // Support shorthand adjacent single-letter products like "AB" or "ABC"
        // only when it looks like plain single-letter variables unless underscores/digits are used.
        // Wait: handle consistently for any pure-alpha multi-char identifier (e.g. AB + CD)!
        for (let k = 0; k < word.length; k++) {
          tokens.push({ kind: "IDENT", value: word[k], pos: start + k });
        }
      } else if (word.length > 1 && /^[A-Za-z]+$/.test(word)) {
        for (let k = 0; k < word.length; k++) {
          tokens.push({ kind: "IDENT", value: word[k], pos: start + k });
        }
      } else {
        tokens.push({ kind: "IDENT", value: word, pos: start });
      }
      continue;
    }

    return {
      ok: false,
      error: `Karakter tidak dikenali "${ch}" pada posisi ${i + 1}. Gunakan variabel A–Z, operator +, *, ^, !, ', atau tanda kurung.`,
    };
  }

  return { ok: true, tokens };
}

function canStartPrimary(tok: Token | undefined): boolean {
  if (!tok) return false;
  return (
    tok.kind === "IDENT" ||
    tok.kind === "CONST" ||
    tok.kind === "NOT_PRE" ||
    tok.kind === "LPAREN"
  );
}

class BooleanParser {
  private readonly tokens: Token[];
  private idx = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token | undefined {
    return this.tokens[this.idx];
  }

  private consume(): Token {
    return this.tokens[this.idx++];
  }

  parse(): AstNode {
    const expr = this.parseOr();
    if (this.idx < this.tokens.length) {
      const stray = this.tokens[this.idx];
      throw new Error(
        `Token tidak terduga "${stray.value}" pada posisi ${stray.pos + 1}.`
      );
    }
    return expr;
  }

  private parseOr(): AstNode {
    let left = this.parseXor();
    while (true) {
      const tok = this.peek();
      if (tok && (tok.kind === "OR" || tok.kind === "NOR")) {
        this.consume();
        const right = this.parseXor();
        left = { kind: "bin", op: tok.kind === "NOR" ? "nor" : "or", left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseXor(): AstNode {
    let left = this.parseAnd();
    while (true) {
      const tok = this.peek();
      if (tok && (tok.kind === "XOR" || tok.kind === "XNOR")) {
        this.consume();
        const right = this.parseAnd();
        left = { kind: "bin", op: tok.kind === "XNOR" ? "xnor" : "xor", left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseAnd(): AstNode {
    let left = this.parseUnary();
    while (true) {
      const tok = this.peek();
      if (tok && (tok.kind === "AND" || tok.kind === "NAND")) {
        this.consume();
        const right = this.parseUnary();
        left = { kind: "bin", op: tok.kind === "NAND" ? "nand" : "and", left, right };
      } else if (canStartPrimary(tok)) {
        // Implicit AND: AB, A'B, A(B+C), (A+B)(C+D)
        const right = this.parseUnary();
        left = { kind: "bin", op: "and", left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): AstNode {
    const tok = this.peek();
    if (tok && tok.kind === "NOT_PRE") {
      this.consume();
      return { kind: "not", child: this.parseUnary() };
    }
    let node = this.parsePrimary();
    while (this.peek()?.kind === "NOT_POST") {
      this.consume();
      node = { kind: "not", child: node };
    }
    return node;
  }

  private parsePrimary(): AstNode {
    const tok = this.peek();
    if (!tok) {
      throw new Error("Ekspresi belum lengkap di akhir kalimat.");
    }
    if (tok.kind === "IDENT") {
      this.consume();
      return { kind: "var", name: tok.value };
    }
    if (tok.kind === "CONST") {
      this.consume();
      return { kind: "const", value: tok.value === "1" ? 1 : 0 };
    }
    if (tok.kind === "LPAREN") {
      this.consume();
      const inner = this.parseOr();
      const close = this.peek();
      if (!close || close.kind !== "RPAREN") {
        throw new Error(`Tanda kurung "(" pada posisi ${tok.pos + 1} belum ditutup.`);
      }
      this.consume();
      return inner;
    }
    throw new Error(`Diharapkan variabel atau "(", tetapi ditemukan "${tok.value}".`);
  }
}

function collectVariables(node: AstNode, set: Set<string>): void {
  if (node.kind === "var") {
    set.add(node.name);
    return;
  }
  if (node.kind === "not") {
    collectVariables(node.child, set);
    return;
  }
  if (node.kind === "bin") {
    collectVariables(node.left, set);
    collectVariables(node.right, set);
  }
}

function formatAst(node: AstNode): string {
  if (node.kind === "const") return String(node.value);
  if (node.kind === "var") return node.name;
  if (node.kind === "not") {
    if (node.child.kind === "var" || node.child.kind === "const") {
      return `${formatAst(node.child)}'`;
    }
    return `!(${formatAst(node.child)})`;
  }
  const sym =
    node.op === "and"
      ? "·"
      : node.op === "or"
        ? " + "
        : node.op === "xor"
          ? " ⊕ "
          : ` ${node.op.toUpperCase()} `;
  const wrapLeft =
    node.left.kind === "bin" && node.left.op !== node.op ? `(${formatAst(node.left)})` : formatAst(node.left);
  const wrapRight =
    node.right.kind === "bin" && node.right.op !== node.op ? `(${formatAst(node.right)})` : formatAst(node.right);
  return `${wrapLeft}${sym}${wrapRight}`;
}

interface BuiltNode {
  compId: string;
  outPin: string;
  depth: number;
}

/**
 * Mengonversi ekspresi Boolean (contoh: `A*B + !C`, `A'B + AB'`, `A·B' + C`)
 * menjadi rangkaian gerbang logika terpasang di grid 20 px.
 */
export function synthesizeLogicFromExpression(rawExpr: string): SynthesizeLogicResult {
  const trimmed = String(rawExpr || "").trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Masukkan ekspresi Boolean terlebih dahulu (mis. A*B + !C).",
    };
  }

  const tokRes = tokenize(trimmed);
  if (!tokRes.ok) return tokRes;
  if (tokRes.tokens.length === 0) {
    return {
      ok: false,
      error: "Ekspresi kosong. Contoh: A*B + !C atau A'B + AB'.",
    };
  }

  let ast: AstNode;
  try {
    ast = new BooleanParser(tokRes.tokens).parse();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Sintaks ekspresi Boolean tidak valid.",
    };
  }

  const varSet = new Set<string>();
  collectVariables(ast, varSet);
  const variables = [...varSet];
  if (variables.length > 5) {
    return {
      ok: false,
      error: `Maksimal 5 variabel input agar papan tetap rapi (ditemukan ${variables.length}: ${variables.join(", ")}).`,
    };
  }

  const components: CircuitComponent[] = [];
  const wires: Wire[] = [];
  const depthMap = new Map<string, number>();
  let seq = 1;
  let wireSeq = 1;

  const varNodeMap = new Map<string, BuiltNode>();
  for (const name of variables) {
    const id = `syn_in_${seq++}`;
    components.push({
      id,
      mode: "logic",
      type: "switch",
      label: name,
      x: 80,
      y: 80,
      rotation: 0,
      props: { value: 0 },
    });
    depthMap.set(id, 0);
    varNodeMap.set(name, { compId: id, outPin: "out", depth: 0 });
  }

  const constNodeMap = new Map<0 | 1, BuiltNode>();
  const negatedVarMap = new Map<string, BuiltNode>();

  function getOrMakeConst(val: 0 | 1): BuiltNode {
    const existing = constNodeMap.get(val);
    if (existing) return existing;
    const id = `syn_c_${seq++}`;
    components.push({
      id,
      mode: "logic",
      type: val === 1 ? "high" : "low",
      label: val === 1 ? "1" : "0",
      x: 80,
      y: 80,
      rotation: 0,
      props: {},
    });
    depthMap.set(id, 0);
    const built: BuiltNode = { compId: id, outPin: "out", depth: 0 };
    constNodeMap.set(val, built);
    return built;
  }

  function addWire(fromComp: string, fromPin: string, toComp: string, toPin: string) {
    wires.push({
      id: `syn_w_${wireSeq++}`,
      fromComp,
      fromPin,
      toComp,
      toPin,
    });
  }

  function compile(node: AstNode): BuiltNode {
    if (node.kind === "const") {
      return getOrMakeConst(node.value);
    }
    if (node.kind === "var") {
      return varNodeMap.get(node.name)!;
    }
    if (node.kind === "not") {
      if (node.child.kind === "var") {
        const cached = negatedVarMap.get(node.child.name);
        if (cached) return cached;
      }
      const childBuilt = compile(node.child);
      const id = `syn_g_${seq++}`;
      const depth = childBuilt.depth + 1;
      components.push({
        id,
        mode: "logic",
        type: "not",
        label: `U${seq}`,
        x: 80,
        y: 80,
        rotation: 0,
        props: {},
      });
      depthMap.set(id, depth);
      addWire(childBuilt.compId, childBuilt.outPin, id, "a");
      const built: BuiltNode = { compId: id, outPin: "out", depth };
      if (node.child.kind === "var") {
        negatedVarMap.set(node.child.name, built);
      }
      return built;
    }

    const leftBuilt = compile(node.left);
    const rightBuilt = compile(node.right);
    const depth = Math.max(leftBuilt.depth, rightBuilt.depth) + 1;
    const id = `syn_g_${seq++}`;
    components.push({
      id,
      mode: "logic",
      type: node.op,
      label: `U${seq}`,
      x: 80,
      y: 80,
      rotation: 0,
      props: {},
    });
    depthMap.set(id, depth);
    addWire(leftBuilt.compId, leftBuilt.outPin, id, "a");
    addWire(rightBuilt.compId, rightBuilt.outPin, id, "b");
    return { compId: id, outPin: "out", depth };
  }

  const rootBuilt = compile(ast);
  const outDepth = rootBuilt.depth + 1;
  const outId = `syn_out_${seq++}`;
  components.push({
    id: outId,
    mode: "logic",
    type: "lamp",
    label: "OUT",
    x: 80,
    y: 80,
    rotation: 0,
    props: {},
  });
  depthMap.set(outId, outDepth);
  addWire(rootBuilt.compId, rootBuilt.outPin, outId, "in");

  // Layout columns by depth & spread vertically on 20px grid
  const byDepth = new Map<number, CircuitComponent[]>();
  for (const comp of components) {
    const d = depthMap.get(comp.id) ?? 0;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d)!.push(comp);
  }

  for (const [depth, colComps] of byDepth.entries()) {
    const x = snapToGrid(80 + depth * 180);
    colComps.forEach((comp, rowIdx) => {
      comp.x = x;
      comp.y = snapToGrid(80 + rowIdx * 80);
    });
  }

  return {
    ok: true,
    components,
    wires,
    variables,
    normalizedExpr: formatAst(ast),
  };
}
