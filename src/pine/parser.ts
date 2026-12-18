/**
 * Pine Script v4/v5/v6 Recursive-Descent Parser
 *
 * Produces a typed AST with unique node IDs (used by the runtime to key
 * per-call-site stateful TA buffers and historical series) and line numbers
 * for clear error diagnostics.
 */

import { lexPineScript, Token, TokenType } from './lexer';

// ---------------------------------------------------------------------------
// AST Types
// ---------------------------------------------------------------------------

export interface CallArg {
  name?: string;
  value: Expr;
}

export interface FuncParam {
  name: string;
  defaultValue?: Expr;
}

export interface IfBranch {
  condition: Expr;
  body: Stmt[];
}

export interface SwitchCase {
  condition?: Expr;
  body: Stmt[];
}

export interface TypeFieldDef {
  name: string;
  fieldType: string;
  defaultValue?: Expr;
}

export type Stmt =
  | {
      kind: 'VarDecl';
      id: number;
      line: number;
      name: string;
      isVar: boolean;
      valueType?: string;
      init: Expr;
    }
  | {
      kind: 'TupleDecl';
      id: number;
      line: number;
      names: string[];
      init: Expr;
    }
  | {
      kind: 'Reassign';
      id: number;
      line: number;
      name: string;
      target?: Expr;
      value: Expr;
    }
  | {
      kind: 'TypeDecl';
      id: number;
      line: number;
      name: string;
      fields: TypeFieldDef[];
    }
  | {
      kind: 'FuncDecl';
      id: number;
      line: number;
      name: string;
      params: FuncParam[];
      body: Stmt[];
    }
  | {
      kind: 'IfStmt';
      id: number;
      line: number;
      branches: IfBranch[];
      elseBody?: Stmt[];
    }
  | {
      kind: 'ForStmt';
      id: number;
      line: number;
      varName: string;
      start: Expr;
      end: Expr;
      step?: Expr;
      body: Stmt[];
    }
  | {
      kind: 'ForInStmt';
      id: number;
      line: number;
      indexVar?: string;
      valueVar: string;
      iterable: Expr;
      body: Stmt[];
    }
  | {
      kind: 'SwitchStmt';
      id: number;
      line: number;
      discriminant?: Expr;
      cases: SwitchCase[];
    }
  | {
      kind: 'WhileStmt';
      id: number;
      line: number;
      condition: Expr;
      body: Stmt[];
    }
  | {
      kind: 'BreakStmt';
      id: number;
      line: number;
    }
  | {
      kind: 'ContinueStmt';
      id: number;
      line: number;
    }
  | {
      kind: 'ExprStmt';
      id: number;
      line: number;
      expr: Expr;
    };

export type Expr =
  | { kind: 'NumberLiteral'; id: number; line: number; value: number }
  | { kind: 'StringLiteral'; id: number; line: number; value: string }
  | { kind: 'ColorLiteral'; id: number; line: number; value: string }
  | { kind: 'BoolLiteral'; id: number; line: number; value: boolean }
  | { kind: 'NaLiteral'; id: number; line: number }
  | { kind: 'Identifier'; id: number; line: number; name: string }
  | { kind: 'UnaryExpr'; id: number; line: number; op: string; operand: Expr }
  | {
      kind: 'BinaryExpr';
      id: number;
      line: number;
      op: string;
      left: Expr;
      right: Expr;
    }
  | {
      kind: 'TernaryExpr';
      id: number;
      line: number;
      condition: Expr;
      consequent: Expr;
      alternate: Expr;
    }
  | {
      kind: 'MemberExpr';
      id: number;
      line: number;
      object: Expr;
      property: string;
    }
  | {
      kind: 'CallExpr';
      id: number;
      line: number;
      callee: Expr;
      args: CallArg[];
    }
  | {
      kind: 'SubscriptExpr';
      id: number;
      line: number;
      object: Expr;
      index: Expr;
    }
  | { kind: 'TupleExpr'; id: number; line: number; elements: Expr[] }
  | {
      kind: 'IfExpr';
      id: number;
      line: number;
      branches: IfBranch[];
      elseBody?: Stmt[];
    }
  | {
      kind: 'ForExpr';
      id: number;
      line: number;
      varName: string;
      start: Expr;
      end: Expr;
      step?: Expr;
      body: Stmt[];
    }
  | {
      kind: 'SwitchExpr';
      id: number;
      line: number;
      discriminant?: Expr;
      cases: SwitchCase[];
    };

export interface Program {
  version: number;
  body: Stmt[];
}

export interface ParseResult {
  program: Program;
  errors: string[];
}

// ---------------------------------------------------------------------------
// Type qualifiers recognized in Pine v4/v5/v6 declarations
// ---------------------------------------------------------------------------

const TYPE_QUALIFIERS = new Set(['series', 'simple', 'const', 'input']);
const TYPE_NAMES = new Set([
  'int',
  'float',
  'bool',
  'string',
  'color',
  'line',
  'label',
  'box',
  'table',
  'plot',
  'hline',
]);

// ---------------------------------------------------------------------------
// Parser Implementation
// ---------------------------------------------------------------------------

class PineParser {
  private tokens: Token[];
  private pos = 0;
  private nextNodeId = 1;
  public errors: string[] = [];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private nid(): number {
    return this.nextNodeId++;
  }

  private peek(offset = 0): Token {
    const idx = this.pos + offset;
    if (idx >= this.tokens.length) {
      return this.tokens[this.tokens.length - 1];
    }
    return this.tokens[idx];
  }

  private advance(): Token {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) {
      this.pos++;
    }
    return tok;
  }

  private check(type: TokenType, value?: string): boolean {
    const tok = this.peek();
    if (tok.type !== type) return false;
    if (value !== undefined && tok.value !== value) return false;
    return true;
  }

  private match(type: TokenType, value?: string): Token | null {
    if (this.check(type, value)) {
      return this.advance();
    }
    return null;
  }

  private expect(type: TokenType, value?: string, msg?: string): Token {
    const tok = this.peek();
    if (tok.type === type && (value === undefined || tok.value === value)) {
      return this.advance();
    }
    const expected = msg ?? (value ? `'${value}'` : type);
    this.errors.push(
      `Line ${tok.line}: Expected ${expected}, got '${tok.value || tok.type}'`
    );
    return tok;
  }

  private skipNewlines(): void {
    while (this.check('NEWLINE')) {
      this.advance();
    }
  }

  private syncToNextLine(): void {
    while (
      !this.check('EOF') &&
      !this.check('NEWLINE') &&
      !this.check('DEDENT')
    ) {
      this.advance();
    }
    if (this.check('NEWLINE')) {
      this.advance();
    }
  }

  public parseProgram(version: number): Program {
    const body: Stmt[] = [];
    this.skipNewlines();
    while (!this.check('EOF')) {
      const startPos = this.pos;
      try {
        const stmt = this.parseStatement();
        if (stmt) body.push(stmt);
        while (this.match('COMMA')) {
          const nextStmt = this.parseStatement();
          if (nextStmt) body.push(nextStmt);
        }
      } catch (err) {
        const tok = this.peek();
        this.errors.push(
          err instanceof Error
            ? err.message
            : `Line ${tok.line}: Unexpected syntax error`
        );
        this.syncToNextLine();
      }
      // Guarantee forward progress
      if (this.pos === startPos && !this.check('EOF')) {
        this.advance();
      }
      this.skipNewlines();
    }
    return { version, body };
  }

  private parseBlock(): Stmt[] {
    const stmts: Stmt[] = [];
    this.skipNewlines();
    if (this.match('INDENT')) {
      this.skipNewlines();
      while (!this.check('DEDENT') && !this.check('EOF')) {
        const startPos = this.pos;
        try {
          const stmt = this.parseStatement();
          if (stmt) stmts.push(stmt);
          while (this.match('COMMA')) {
            const nextStmt = this.parseStatement();
            if (nextStmt) stmts.push(nextStmt);
          }
        } catch (err) {
          const tok = this.peek();
          this.errors.push(
            err instanceof Error
              ? err.message
              : `Line ${tok.line}: Unexpected syntax error`
          );
          this.syncToNextLine();
        }
        if (this.pos === startPos && !this.check('DEDENT') && !this.check('EOF')) {
          this.advance();
        }
        this.skipNewlines();
      }
      this.match('DEDENT');
    } else {
      // Single-line inline body (e.g. `if cond \n` fallback or `f(x) => expr`)
      const stmt = this.parseStatement();
      if (stmt) stmts.push(stmt);
    }
    return stmts;
  }

  private parseStatement(): Stmt | null {
    this.skipNewlines();
    const tok = this.peek();
    if (tok.type === 'EOF' || tok.type === 'DEDENT') return null;

    // 1. Control flow statements
    if (tok.type === 'KEYWORD' && tok.value === 'if') {
      return this.parseIfStmt();
    }
    if (tok.type === 'KEYWORD' && tok.value === 'for') {
      return this.parseForStmt();
    }
    if (tok.type === 'KEYWORD' && tok.value === 'while') {
      return this.parseWhileStmt();
    }
    if (tok.type === 'KEYWORD' && tok.value === 'switch') {
      return this.parseSwitchStmt();
    }
    if (tok.type === 'KEYWORD' && tok.value === 'break') {
      this.advance();
      this.match('NEWLINE');
      return { kind: 'BreakStmt', id: this.nid(), line: tok.line };
    }
    if (tok.type === 'KEYWORD' && tok.value === 'continue') {
      this.advance();
      this.match('NEWLINE');
      return { kind: 'ContinueStmt', id: this.nid(), line: tok.line };
    }

    // 1b. User-defined type declaration: `type Name\n    ...`
    if (
      tok.type === 'IDENT' &&
      tok.value === 'type' &&
      this.peek(1).type === 'IDENT' &&
      (this.peek(2).type === 'NEWLINE' || this.peek(2).type === 'INDENT')
    ) {
      return this.parseTypeDecl();
    }

    // 2. Tuple destructuring: `[a, b, c] = expr`
    if (tok.type === 'LBRACKET' && this.isTupleDestructuring()) {
      return this.parseTupleDecl();
    }

    // 3. Function declaration: `name(params) => ...`
    if (tok.type === 'IDENT' && this.isFuncDecl()) {
      return this.parseFuncDecl();
    }

    // 4. Variable declaration: `[var|varip] [qualifier] [type] name = expr`
    const varDecl = this.tryParseVarDecl();
    if (varDecl) {
      return varDecl;
    }

    // 5. Reassignment: `name := expr`, `obj.field := expr`, or compound `+=`, `-=`, etc.
    const reassign = this.tryParseReassign();
    if (reassign) {
      return reassign;
    }

    // 6. Expression statement
    const expr = this.parseExpression();
    this.match('NEWLINE');
    return { kind: 'ExprStmt', id: this.nid(), line: tok.line, expr };
  }

  private parseTypeDecl(): Stmt {
    const typeTok = this.advance(); // 'type'
    const nameTok = this.expect('IDENT', undefined, 'type name');
    this.skipNewlines();
    const fields: TypeFieldDef[] = [];
    if (this.match('INDENT')) {
      this.skipNewlines();
      while (!this.check('DEDENT') && !this.check('EOF')) {
        const startPos = this.pos;
        // Parse field type: `float`, `float []`, `chart.point []`, `array<string>`, `BAR`, etc.
        let fieldType = this.advance().value;
        while (this.match('DOT')) {
          fieldType += '.' + this.advance().value;
        }
        if (this.check('OP', '<')) {
          this.advance();
          let inner = '';
          while (
            !this.check('OP', '>') &&
            !this.check('EOF') &&
            !this.check('NEWLINE')
          ) {
            inner += this.advance().value;
          }
          this.match('OP', '>');
          fieldType += `<${inner}>`;
        }
        if (this.check('LBRACKET') && this.peek(1).type === 'RBRACKET') {
          this.advance();
          this.advance();
          fieldType += '[]';
        }
        const fieldNameTok = this.expect('IDENT', undefined, 'field name');
        let defaultValue: Expr | undefined;
        if (this.match('OP', '=')) {
          defaultValue = this.parseExpression();
        }
        fields.push({
          name: fieldNameTok.value,
          fieldType,
          defaultValue,
        });
        this.match('NEWLINE');
        if (this.pos === startPos && !this.check('DEDENT') && !this.check('EOF')) {
          this.advance();
        }
        this.skipNewlines();
      }
      this.match('DEDENT');
    }
    return {
      kind: 'TypeDecl',
      id: this.nid(),
      line: typeTok.line,
      name: nameTok.value,
      fields,
    };
  }

  private tryParseReassign(): Stmt | null {
    const savedPos = this.pos;
    if (!this.check('IDENT')) return null;

    const startTok = this.advance();
    let target: Expr = {
      kind: 'Identifier',
      id: this.nid(),
      line: startTok.line,
      name: startTok.value,
    };

    // Allow dotted member chain on LHS: `VP.startIndex := ...`
    while (this.match('DOT')) {
      const propTok = this.peek();
      if (propTok.type === 'IDENT' || propTok.type === 'KEYWORD') {
        this.advance();
        target = {
          kind: 'MemberExpr',
          id: this.nid(),
          line: propTok.line,
          object: target,
          property: propTok.value,
        };
      } else {
        this.pos = savedPos;
        return null;
      }
    }

    const opTok = this.peek();
    if (
      opTok.type === 'OP' &&
      (opTok.value === ':=' ||
        opTok.value === '+=' ||
        opTok.value === '-=' ||
        opTok.value === '*=' ||
        opTok.value === '/=' ||
        opTok.value === '%=')
    ) {
      this.advance();
      const rhs = this.parseExpression();
      this.match('NEWLINE');
      let value = rhs;
      if (opTok.value !== ':=') {
        const binOp = opTok.value[0];
        value = {
          kind: 'BinaryExpr',
          id: this.nid(),
          line: startTok.line,
          op: binOp,
          left: target,
          right: rhs,
        };
      }
      return {
        kind: 'Reassign',
        id: this.nid(),
        line: startTok.line,
        name: target.kind === 'Identifier' ? target.name : startTok.value,
        target: target.kind === 'MemberExpr' ? target : undefined,
        value,
      };
    }

    this.pos = savedPos;
    return null;
  }

  private isTupleDestructuring(): boolean {
    let i = 1;
    while (true) {
      const t = this.peek(i);
      if (t.type === 'EOF' || t.type === 'NEWLINE') return false;
      if (t.type === 'RBRACKET') {
        return this.peek(i + 1).type === 'OP' && this.peek(i + 1).value === '=';
      }
      if (t.type !== 'IDENT' && t.type !== 'COMMA') return false;
      i++;
    }
  }

  private parseTupleDecl(): Stmt {
    const startTok = this.expect('LBRACKET');
    const names: string[] = [];
    while (!this.check('RBRACKET') && !this.check('EOF')) {
      const idTok = this.expect('IDENT', undefined, 'variable name');
      names.push(idTok.value);
      if (!this.match('COMMA')) break;
    }
    this.expect('RBRACKET');
    this.expect('OP', '=');
    const init = this.parseExpression();
    this.match('NEWLINE');
    return {
      kind: 'TupleDecl',
      id: this.nid(),
      line: startTok.line,
      names,
      init,
    };
  }

  private isFuncDecl(): boolean {
    if (this.peek(0).type !== 'IDENT' || this.peek(1).type !== 'LPAREN') {
      return false;
    }
    let depth = 0;
    let i = 1;
    while (true) {
      const t = this.peek(i);
      if (t.type === 'EOF' || t.type === 'NEWLINE') return false;
      if (t.type === 'LPAREN') depth++;
      else if (t.type === 'RPAREN') {
        depth--;
        if (depth === 0) {
          return this.peek(i + 1).type === 'ARROW';
        }
      }
      i++;
    }
  }

  private parseFuncDecl(): Stmt {
    const nameTok = this.expect('IDENT');
    this.expect('LPAREN');
    const params: FuncParam[] = [];
    while (!this.check('RPAREN') && !this.check('EOF')) {
      // Optional type qualifier/name before param name (e.g. `series float src` or `int len`)
      let pTok = this.advance();
      if (
        pTok.type === 'IDENT' &&
        (TYPE_QUALIFIERS.has(pTok.value) || TYPE_NAMES.has(pTok.value)) &&
        this.peek().type === 'IDENT'
      ) {
        pTok = this.advance();
        if (
          pTok.type === 'IDENT' &&
          TYPE_NAMES.has(pTok.value) &&
          this.peek().type === 'IDENT'
        ) {
          pTok = this.advance();
        }
      }
      let defaultValue: Expr | undefined;
      if (this.match('OP', '=')) {
        defaultValue = this.parseExpression();
      }
      params.push({ name: pTok.value, defaultValue });
      if (!this.match('COMMA')) break;
    }
    this.expect('RPAREN');
    this.expect('ARROW');

    let body: Stmt[];
    if (this.check('NEWLINE')) {
      this.skipNewlines();
      body = this.parseBlock();
    } else {
      const expr = this.parseExpression();
      this.match('NEWLINE');
      body = [{ kind: 'ExprStmt', id: this.nid(), line: nameTok.line, expr }];
    }

    return {
      kind: 'FuncDecl',
      id: this.nid(),
      line: nameTok.line,
      name: nameTok.value,
      params,
      body,
    };
  }

  private tryParseVarDecl(): Stmt | null {
    const savedPos = this.pos;
    const startTok = this.peek();
    let isVar = false;
    let valueType: string | undefined;

    if (
      this.check('KEYWORD', 'var') ||
      this.check('KEYWORD', 'varip')
    ) {
      isVar = true;
      this.advance();
    }

    // Optional qualifier: series | simple | const
    if (this.check('IDENT') && TYPE_QUALIFIERS.has(this.peek().value)) {
      // Only consume as qualifier if followed by another IDENT
      if (this.peek(1).type === 'IDENT') {
        this.advance();
      }
    }

    // Optional type name: built-in (`int`, `float`, `chart.point`), generic (`array<float>`),
    // or UDT (`BAR`, `barData`), optionally followed by `[]` for array types.
    if (this.check('IDENT')) {
      const typeStart = this.pos;
      let tName = this.advance().value;
      while (this.match('DOT') && this.check('IDENT')) {
        tName += '.' + this.advance().value;
      }
      if (this.check('OP', '<')) {
        this.advance();
        let inner = '';
        while (
          !this.check('OP', '>') &&
          !this.check('EOF') &&
          !this.check('NEWLINE')
        ) {
          inner += this.advance().value;
        }
        if (this.match('OP', '>')) {
          tName += `<${inner}>`;
        } else {
          this.pos = typeStart;
          tName = '';
        }
      }
      if (tName && this.check('LBRACKET') && this.peek(1).type === 'RBRACKET') {
        this.advance();
        this.advance();
        tName += '[]';
      }
      if (
        tName &&
        this.check('IDENT') &&
        this.peek(1).type === 'OP' &&
        this.peek(1).value === '='
      ) {
        valueType = tName;
      } else {
        this.pos = typeStart;
      }
    }

    if (
      this.check('IDENT') &&
      this.peek(1).type === 'OP' &&
      this.peek(1).value === '='
    ) {
      const nameTok = this.advance();
      this.advance(); // '='
      const init = this.parseExpression();
      this.match('NEWLINE');
      return {
        kind: 'VarDecl',
        id: this.nid(),
        line: startTok.line,
        name: nameTok.value,
        isVar,
        valueType,
        init,
      };
    }

    // Backtrack if it wasn't a variable declaration
    this.pos = savedPos;
    return null;
  }

  private parseIfStmt(): Stmt {
    const ifTok = this.expect('KEYWORD', 'if');
    const branches: IfBranch[] = [];
    const firstCond = this.parseExpression();
    const firstBody = this.parseBlock();
    branches.push({ condition: firstCond, body: firstBody });

    let elseBody: Stmt[] | undefined;

    while (true) {
      const saved = this.pos;
      this.skipNewlines();
      if (this.match('KEYWORD', 'else')) {
        if (this.match('KEYWORD', 'if')) {
          const cond = this.parseExpression();
          const body = this.parseBlock();
          branches.push({ condition: cond, body });
        } else {
          elseBody = this.parseBlock();
          break;
        }
      } else {
        this.pos = saved;
        break;
      }
    }

    return {
      kind: 'IfStmt',
      id: this.nid(),
      line: ifTok.line,
      branches,
      elseBody,
    };
  }

  private parseForStmt(): Stmt {
    const forTok = this.expect('KEYWORD', 'for');

    // `for [idx, elem] in iterable`
    if (this.match('LBRACKET')) {
      const idxTok = this.expect('IDENT', undefined, 'index variable');
      this.expect('COMMA');
      const valTok = this.expect('IDENT', undefined, 'element variable');
      this.expect('RBRACKET');
      this.expect('KEYWORD', 'in');
      const iterable = this.parseExpression();
      const body = this.parseBlock();
      return {
        kind: 'ForInStmt',
        id: this.nid(),
        line: forTok.line,
        indexVar: idxTok.value,
        valueVar: valTok.value,
        iterable,
        body,
      };
    }

    const varTok = this.expect('IDENT', undefined, 'loop variable');

    // `for elem in iterable`
    if (this.match('KEYWORD', 'in')) {
      const iterable = this.parseExpression();
      const body = this.parseBlock();
      return {
        kind: 'ForInStmt',
        id: this.nid(),
        line: forTok.line,
        valueVar: varTok.value,
        iterable,
        body,
      };
    }

    // `for i = start to end [by step]`
    this.expect('OP', '=');
    const start = this.parseExpression();
    this.expect('KEYWORD', 'to');
    const end = this.parseExpression();
    let step: Expr | undefined;
    if (this.match('KEYWORD', 'by')) {
      step = this.parseExpression();
    }
    const body = this.parseBlock();
    return {
      kind: 'ForStmt',
      id: this.nid(),
      line: forTok.line,
      varName: varTok.value,
      start,
      end,
      step,
      body,
    };
  }

  private parseSwitchStmt(): Stmt {
    const swTok = this.expect('KEYWORD', 'switch');
    let discriminant: Expr | undefined;
    if (!this.check('NEWLINE') && !this.check('INDENT') && !this.check('EOF')) {
      discriminant = this.parseExpression();
    }
    this.skipNewlines();

    const cases: SwitchCase[] = [];
    if (this.match('INDENT')) {
      this.skipNewlines();
      while (!this.check('DEDENT') && !this.check('EOF')) {
        const startPos = this.pos;
        const armLine = this.peek().line;
        let condition: Expr | undefined;
        if (!this.match('ARROW')) {
          condition = this.parseExpression();
          this.expect('ARROW', undefined, "'=>' in switch arm");
        }
        let body: Stmt[];
        if (this.check('NEWLINE')) {
          this.skipNewlines();
          body = this.parseBlock();
        } else {
          const expr = this.parseExpression();
          this.match('NEWLINE');
          body = [{ kind: 'ExprStmt', id: this.nid(), line: armLine, expr }];
        }
        cases.push({ condition, body });
        if (this.pos === startPos && !this.check('DEDENT') && !this.check('EOF')) {
          this.advance();
        }
        this.skipNewlines();
      }
      this.match('DEDENT');
    }

    return {
      kind: 'SwitchStmt',
      id: this.nid(),
      line: swTok.line,
      discriminant,
      cases,
    };
  }

  private parseWhileStmt(): Stmt {
    const whileTok = this.expect('KEYWORD', 'while');
    const condition = this.parseExpression();
    const body = this.parseBlock();
    return {
      kind: 'WhileStmt',
      id: this.nid(),
      line: whileTok.line,
      condition,
      body,
    };
  }

  // -------------------------------------------------------------------------
  // Expressions
  // -------------------------------------------------------------------------

  private parseExpression(): Expr {
    if (this.check('KEYWORD', 'if')) {
      const stmt = this.parseIfStmt();
      if (stmt.kind === 'IfStmt') {
        return {
          kind: 'IfExpr',
          id: stmt.id,
          line: stmt.line,
          branches: stmt.branches,
          elseBody: stmt.elseBody,
        };
      }
    }
    if (this.check('KEYWORD', 'for')) {
      const stmt = this.parseForStmt();
      if (stmt.kind === 'ForStmt') {
        return {
          kind: 'ForExpr',
          id: stmt.id,
          line: stmt.line,
          varName: stmt.varName,
          start: stmt.start,
          end: stmt.end,
          step: stmt.step,
          body: stmt.body,
        };
      }
    }
    if (this.check('KEYWORD', 'switch')) {
      const stmt = this.parseSwitchStmt();
      if (stmt.kind === 'SwitchStmt') {
        return {
          kind: 'SwitchExpr',
          id: stmt.id,
          line: stmt.line,
          discriminant: stmt.discriminant,
          cases: stmt.cases,
        };
      }
    }
    return this.parseTernary();
  }

  private parseTernary(): Expr {
    const expr = this.parseOr();
    if (this.match('QUESTION')) {
      const consequent = this.parseExpression();
      this.expect('COLON', undefined, "':' in ternary expression");
      const alternate = this.parseExpression();
      return {
        kind: 'TernaryExpr',
        id: this.nid(),
        line: expr.line,
        condition: expr,
        consequent,
        alternate,
      };
    }
    return expr;
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.match('KEYWORD', 'or')) {
      const right = this.parseAnd();
      left = {
        kind: 'BinaryExpr',
        id: this.nid(),
        line: left.line,
        op: 'or',
        left,
        right,
      };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseEquality();
    while (this.match('KEYWORD', 'and')) {
      const right = this.parseEquality();
      left = {
        kind: 'BinaryExpr',
        id: this.nid(),
        line: left.line,
        op: 'and',
        left,
        right,
      };
    }
    return left;
  }

  private parseEquality(): Expr {
    let left = this.parseComparison();
    while (this.check('OP', '==') || this.check('OP', '!=')) {
      const op = this.advance().value;
      const right = this.parseComparison();
      left = {
        kind: 'BinaryExpr',
        id: this.nid(),
        line: left.line,
        op,
        left,
        right,
      };
    }
    return left;
  }

  private parseComparison(): Expr {
    let left = this.parseAdditive();
    while (
      this.check('OP', '<') ||
      this.check('OP', '<=') ||
      this.check('OP', '>') ||
      this.check('OP', '>=')
    ) {
      const op = this.advance().value;
      const right = this.parseAdditive();
      left = {
        kind: 'BinaryExpr',
        id: this.nid(),
        line: left.line,
        op,
        left,
        right,
      };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (this.check('OP', '+') || this.check('OP', '-')) {
      const op = this.advance().value;
      const right = this.parseMultiplicative();
      left = {
        kind: 'BinaryExpr',
        id: this.nid(),
        line: left.line,
        op,
        left,
        right,
      };
    }
    return left;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (
      this.check('OP', '*') ||
      this.check('OP', '/') ||
      this.check('OP', '%')
    ) {
      const op = this.advance().value;
      const right = this.parseUnary();
      left = {
        kind: 'BinaryExpr',
        id: this.nid(),
        line: left.line,
        op,
        left,
        right,
      };
    }
    return left;
  }

  private parseUnary(): Expr {
    if (
      this.check('OP', '-') ||
      this.check('OP', '+') ||
      this.check('KEYWORD', 'not')
    ) {
      const tok = this.advance();
      const operand = this.parseUnary();
      return {
        kind: 'UnaryExpr',
        id: this.nid(),
        line: tok.line,
        op: tok.value,
        operand,
      };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();

    while (true) {
      if (this.match('DOT')) {
        const propTok = this.peek();
        if (propTok.type === 'IDENT' || propTok.type === 'KEYWORD') {
          this.advance();
          expr = {
            kind: 'MemberExpr',
            id: this.nid(),
            line: propTok.line,
            object: expr,
            property: propTok.value,
          };
        } else {
          this.errors.push(
            `Line ${propTok.line}: Expected property name after '.'`
          );
          break;
        }
      } else if (
        expr.kind === 'MemberExpr' &&
        this.check('OP', '<') &&
        this.isGenericTypeArgs()
      ) {
        // Generic type parameter syntax such as `array.new<float>(0)` or `array.new<chart.point>(0)`
        this.advance(); // '<'
        while (!this.check('OP', '>') && !this.check('EOF')) {
          this.advance();
        }
        this.match('OP', '>');
      } else if (this.match('LPAREN')) {
        const args: CallArg[] = [];
        while (!this.check('RPAREN') && !this.check('EOF')) {
          // Check for named argument: `name = expr`
          if (
            (this.check('IDENT') || this.check('KEYWORD')) &&
            this.peek(1).type === 'OP' &&
            this.peek(1).value === '='
          ) {
            const nameTok = this.advance();
            this.advance(); // '='
            const value = this.parseExpression();
            args.push({ name: nameTok.value, value });
          } else {
            const value = this.parseExpression();
            args.push({ value });
          }
          if (!this.match('COMMA')) break;
        }
        this.expect('RPAREN', undefined, "')' to close argument list");
        expr = {
          kind: 'CallExpr',
          id: this.nid(),
          line: expr.line,
          callee: expr,
          args,
        };
      } else if (this.match('LBRACKET')) {
        const index = this.parseExpression();
        this.expect('RBRACKET', undefined, "']' to close subscript");
        expr = {
          kind: 'SubscriptExpr',
          id: this.nid(),
          line: expr.line,
          object: expr,
          index,
        };
      } else {
        break;
      }
    }

    return expr;
  }

  private isGenericTypeArgs(): boolean {
    let i = 1;
    if (this.peek(i).type !== 'IDENT') return false;
    i++;
    while (this.peek(i).type === 'DOT' && this.peek(i + 1).type === 'IDENT') {
      i += 2;
    }
    return (
      this.peek(i).type === 'OP' &&
      this.peek(i).value === '>' &&
      this.peek(i + 1).type === 'LPAREN'
    );
  }

  private parsePrimary(): Expr {
    const tok = this.peek();

    if (tok.type === 'NUMBER') {
      this.advance();
      return {
        kind: 'NumberLiteral',
        id: this.nid(),
        line: tok.line,
        value: parseFloat(tok.value),
      };
    }

    if (tok.type === 'STRING') {
      this.advance();
      return {
        kind: 'StringLiteral',
        id: this.nid(),
        line: tok.line,
        value: tok.value,
      };
    }

    if (tok.type === 'COLOR') {
      this.advance();
      return {
        kind: 'ColorLiteral',
        id: this.nid(),
        line: tok.line,
        value: tok.value,
      };
    }

    if (tok.type === 'KEYWORD' && tok.value === 'true') {
      this.advance();
      return {
        kind: 'BoolLiteral',
        id: this.nid(),
        line: tok.line,
        value: true,
      };
    }

    if (tok.type === 'KEYWORD' && tok.value === 'false') {
      this.advance();
      return {
        kind: 'BoolLiteral',
        id: this.nid(),
        line: tok.line,
        value: false,
      };
    }

    if (tok.type === 'KEYWORD' && tok.value === 'na') {
      this.advance();
      return { kind: 'NaLiteral', id: this.nid(), line: tok.line };
    }

    if (tok.type === 'IDENT') {
      this.advance();
      return {
        kind: 'Identifier',
        id: this.nid(),
        line: tok.line,
        name: tok.value,
      };
    }

    if (tok.type === 'LPAREN') {
      this.advance();
      const inner = this.parseExpression();
      this.expect('RPAREN', undefined, "')'");
      return inner;
    }

    if (tok.type === 'LBRACKET') {
      this.advance();
      const elements: Expr[] = [];
      while (!this.check('RBRACKET') && !this.check('EOF')) {
        elements.push(this.parseExpression());
        if (!this.match('COMMA')) break;
      }
      this.expect('RBRACKET', undefined, "']'");
      return {
        kind: 'TupleExpr',
        id: this.nid(),
        line: tok.line,
        elements,
      };
    }

    this.errors.push(
      `Line ${tok.line}: Unexpected token '${tok.value || tok.type}'`
    );
    this.advance();
    return { kind: 'NaLiteral', id: this.nid(), line: tok.line };
  }
}

/**
 * Lex and parse a Pine Script source string into an AST.
 */
export function parsePineScript(source: string): ParseResult {
  const { tokens, version, errors: lexErrors } = lexPineScript(source);
  const parser = new PineParser(tokens);
  const program = parser.parseProgram(version);
  return {
    program,
    errors: [...lexErrors, ...parser.errors],
  };
}
