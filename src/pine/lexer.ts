/**
 * Pine Script v4/v5/v6 Lexer
 *
 * Tokenizes Pine Script source code into a flat stream of tokens including
 * Python-style INDENT / DEDENT / NEWLINE tokens, while respecting Pine Script's
 * line-continuation rules (inside parentheses/brackets, after trailing operators,
 * or before leading continuation operators).
 */

export type TokenType =
  | 'NUMBER'
  | 'STRING'
  | 'COLOR'
  | 'IDENT'
  | 'KEYWORD'
  | 'OP'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACKET'
  | 'RBRACKET'
  | 'COMMA'
  | 'DOT'
  | 'QUESTION'
  | 'COLON'
  | 'ARROW'
  | 'NEWLINE'
  | 'INDENT'
  | 'DEDENT'
  | 'EOF';

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  col: number;
}

export interface LexResult {
  tokens: Token[];
  version: number;
  errors: string[];
}

export const PINE_KEYWORDS = new Set([
  'var',
  'varip',
  'if',
  'else',
  'for',
  'to',
  'by',
  'in',
  'while',
  'switch',
  'and',
  'or',
  'not',
  'true',
  'false',
  'na',
  'break',
  'continue',
]);

const TRAILING_CONTINUATION_OPS = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  '=',
  ':=',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '==',
  '!=',
  '<',
  '<=',
  '>',
  '>=',
  'and',
  'or',
  '?',
  ':',
  ',',
]);

const LEADING_CONTINUATION_VALUES = new Set([
  '?',
  ':',
  ',',
  'and',
  'or',
  '+',
  '*',
  '/',
  '%',
  '==',
  '!=',
  '<',
  '<=',
  '>',
  '>=',
  '.',
]);

/**
 * Extract `//@version=N` directive from Pine Script source. Defaults to 5.
 */
export function extractPineVersion(source: string): number {
  const match = source.match(/\/\/@version\s*=\s*(\d+)/);
  if (match) {
    const v = parseInt(match[1], 10);
    if (!Number.isNaN(v)) return v;
  }
  return 5;
}

/**
 * Tokenize a single logical line (without leading indentation or trailing newline).
 */
function lexLine(
  lineText: string,
  lineNum: number,
  startCol: number,
  errors: string[]
): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = lineText.length;

  while (i < len) {
    const ch = lineText[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }

    // Single-line comment
    if (ch === '/' && lineText[i + 1] === '/') {
      break;
    }

    const col = startCol + i;

    // String literal ("..." or '...')
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let str = '';
      i++;
      let closed = false;
      while (i < len) {
        const c = lineText[i];
        if (c === '\\' && i + 1 < len) {
          const next = lineText[i + 1];
          if (next === 'n') str += '\n';
          else if (next === 't') str += '\t';
          else if (next === 'r') str += '\r';
          else str += next;
          i += 2;
          continue;
        }
        if (c === quote) {
          i++;
          closed = true;
          break;
        }
        str += c;
        i++;
      }
      if (!closed) {
        errors.push(`Line ${lineNum}: Unterminated string literal`);
      }
      tokens.push({ type: 'STRING', value: str, line: lineNum, col });
      continue;
    }

    // Hex color literal (#RRGGBB or #RRGGBBAA)
    if (ch === '#') {
      let j = i + 1;
      while (j < len && /[0-9a-fA-F]/.test(lineText[j])) {
        j++;
      }
      const hex = lineText.slice(i, j);
      if (hex.length === 7 || hex.length === 9 || hex.length === 4) {
        tokens.push({ type: 'COLOR', value: hex, line: lineNum, col });
        i = j;
        continue;
      } else {
        errors.push(`Line ${lineNum}: Invalid hex color literal '${hex}'`);
        i = j;
        continue;
      }
    }

    // Number literal (123, 12.34, .5, 1e-5)
    if (
      (ch >= '0' && ch <= '9') ||
      (ch === '.' && i + 1 < len && lineText[i + 1] >= '0' && lineText[i + 1] <= '9')
    ) {
      let j = i;
      let hasDot = false;
      while (j < len) {
        const c = lineText[j];
        if (c >= '0' && c <= '9') {
          j++;
        } else if (c === '.' && !hasDot) {
          hasDot = true;
          j++;
        } else if ((c === 'e' || c === 'E') && j > i) {
          j++;
          if (j < len && (lineText[j] === '+' || lineText[j] === '-')) {
            j++;
          }
        } else {
          break;
        }
      }
      tokens.push({
        type: 'NUMBER',
        value: lineText.slice(i, j),
        line: lineNum,
        col,
      });
      i = j;
      continue;
    }

    // Identifier or keyword
    if (
      (ch >= 'a' && ch <= 'z') ||
      (ch >= 'A' && ch <= 'Z') ||
      ch === '_'
    ) {
      let j = i + 1;
      while (j < len) {
        const c = lineText[j];
        if (
          (c >= 'a' && c <= 'z') ||
          (c >= 'A' && c <= 'Z') ||
          (c >= '0' && c <= '9') ||
          c === '_'
        ) {
          j++;
        } else {
          break;
        }
      }
      const word = lineText.slice(i, j);
      if (PINE_KEYWORDS.has(word)) {
        tokens.push({ type: 'KEYWORD', value: word, line: lineNum, col });
      } else {
        tokens.push({ type: 'IDENT', value: word, line: lineNum, col });
      }
      i = j;
      continue;
    }

    // Two-character operators
    const two = lineText.slice(i, i + 2);
    if (two === '=>') {
      tokens.push({ type: 'ARROW', value: '=>', line: lineNum, col });
      i += 2;
      continue;
    }
    if (
      two === ':=' ||
      two === '==' ||
      two === '!=' ||
      two === '<=' ||
      two === '>=' ||
      two === '+=' ||
      two === '-=' ||
      two === '*=' ||
      two === '/=' ||
      two === '%='
    ) {
      tokens.push({ type: 'OP', value: two, line: lineNum, col });
      i += 2;
      continue;
    }

    // Single-character punctuation & operators
    switch (ch) {
      case '(':
        tokens.push({ type: 'LPAREN', value: '(', line: lineNum, col });
        i++;
        continue;
      case ')':
        tokens.push({ type: 'RPAREN', value: ')', line: lineNum, col });
        i++;
        continue;
      case '[':
        tokens.push({ type: 'LBRACKET', value: '[', line: lineNum, col });
        i++;
        continue;
      case ']':
        tokens.push({ type: 'RBRACKET', value: ']', line: lineNum, col });
        i++;
        continue;
      case ',':
        tokens.push({ type: 'COMMA', value: ',', line: lineNum, col });
        i++;
        continue;
      case '.':
        tokens.push({ type: 'DOT', value: '.', line: lineNum, col });
        i++;
        continue;
      case '?':
        tokens.push({ type: 'QUESTION', value: '?', line: lineNum, col });
        i++;
        continue;
      case ':':
        tokens.push({ type: 'COLON', value: ':', line: lineNum, col });
        i++;
        continue;
      case '+':
      case '-':
      case '*':
      case '/':
      case '%':
      case '=':
      case '<':
      case '>':
        tokens.push({ type: 'OP', value: ch, line: lineNum, col });
        i++;
        continue;
      default:
        errors.push(`Line ${lineNum}: Unexpected character '${ch}'`);
        i++;
        continue;
    }
  }

  return tokens;
}

/**
 * Check if the tokens of a completed line end in a block header (if/else/for/while/switch/=>)
 * that expects an indented block on the following line.
 */
function lineOpensBlock(lineTokens: Token[]): boolean {
  if (lineTokens.length === 0) return false;
  const last = lineTokens[lineTokens.length - 1];
  if (last.type === 'ARROW') return true;
  const first = lineTokens[0];
  if (first.type === 'KEYWORD') {
    if (
      first.value === 'if' ||
      first.value === 'else' ||
      first.value === 'for' ||
      first.value === 'while' ||
      first.value === 'switch'
    ) {
      return true;
    }
  }
  if (first.type === 'IDENT' && first.value === 'type' && lineTokens.length >= 2 && lineTokens[1].type === 'IDENT') {
    return true;
  }
  // Check for `x = if ...` or `x := if ...` (if-expression block header)
  for (let i = 0; i < lineTokens.length; i++) {
    const t = lineTokens[i];
    if (
      t.type === 'OP' &&
      (t.value === '=' || t.value === ':=') &&
      i + 1 < lineTokens.length &&
      lineTokens[i + 1].type === 'KEYWORD' &&
      (lineTokens[i + 1].value === 'if' || lineTokens[i + 1].value === 'switch')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Lex a Pine Script source string into tokens.
 */
export function lexPineScript(source: string): LexResult {
  const version = extractPineVersion(source);
  const errors: string[] = [];
  const rawLines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  interface LineEntry {
    lineNum: number;
    indent: number;
    tokens: Token[];
  }

  // First pass: tokenize each non-empty, non-comment line and measure indentation
  const lines: LineEntry[] = [];
  for (let idx = 0; idx < rawLines.length; idx++) {
    const raw = rawLines[idx];
    const lineNum = idx + 1;

    // Measure leading indentation (tab = 4 spaces)
    let indent = 0;
    let pos = 0;
    while (pos < raw.length) {
      if (raw[pos] === ' ') {
        indent += 1;
        pos++;
      } else if (raw[pos] === '\t') {
        indent += 4;
        pos++;
      } else {
        break;
      }
    }

    const content = raw.slice(pos);
    if (content.length === 0 || content.startsWith('//')) {
      continue;
    }

    const lineTokens = lexLine(content, lineNum, pos + 1, errors);
    if (lineTokens.length === 0) continue;

    lines.push({ lineNum, indent, tokens: lineTokens });
  }

  // Second pass: emit INDENT / DEDENT / NEWLINE with line continuation handling
  const out: Token[] = [];
  const indentStack: number[] = [0];
  let parenDepth = 0;
  let prevLineTokens: Token[] = [];
  let prevOpenedBlock = false;

  for (let li = 0; li < lines.length; li++) {
    const entry = lines[li];
    const firstTok = entry.tokens[0];
    const prevLastTok = out.length > 0 ? out[out.length - 1] : null;

    // Determine whether this line is a continuation of the previous line
    let isContinuation = false;
    if (parenDepth > 0) {
      isContinuation = true;
    } else if (prevLastTok && TRAILING_CONTINUATION_OPS.has(prevLastTok.value)) {
      isContinuation = true;
    } else if (
      firstTok &&
      LEADING_CONTINUATION_VALUES.has(firstTok.value) &&
      out.length > 0
    ) {
      isContinuation = true;
    } else if (
      entry.indent > indentStack[indentStack.length - 1] &&
      !prevOpenedBlock &&
      out.length > 0
    ) {
      // Indented line when previous line did NOT open a block => Pine line continuation
      isContinuation = true;
    }

    if (!isContinuation) {
      // Emit NEWLINE for previous logical line
      if (out.length > 0 && out[out.length - 1].type !== 'NEWLINE') {
        out.push({
          type: 'NEWLINE',
          value: '\n',
          line: prevLastTok ? prevLastTok.line : entry.lineNum,
          col: 1,
        });
      }

      const currentIndent = indentStack[indentStack.length - 1];
      if (entry.indent > currentIndent) {
        indentStack.push(entry.indent);
        out.push({
          type: 'INDENT',
          value: '',
          line: entry.lineNum,
          col: 1,
        });
      } else if (entry.indent < currentIndent) {
        while (
          indentStack.length > 1 &&
          indentStack[indentStack.length - 1] > entry.indent
        ) {
          indentStack.pop();
          out.push({
            type: 'DEDENT',
            value: '',
            line: entry.lineNum,
            col: 1,
          });
        }
      }

      prevLineTokens = [...entry.tokens];
    } else {
      prevLineTokens = prevLineTokens.concat(entry.tokens);
    }

    // Append tokens and update paren/bracket depth
    for (const tok of entry.tokens) {
      if (tok.type === 'LPAREN' || tok.type === 'LBRACKET') {
        parenDepth++;
      } else if (tok.type === 'RPAREN' || tok.type === 'RBRACKET') {
        parenDepth = Math.max(0, parenDepth - 1);
      }
      out.push(tok);
    }

    prevOpenedBlock = parenDepth === 0 && lineOpensBlock(prevLineTokens);
  }

  // Close remaining open indentation levels
  const lastLine = lines.length > 0 ? lines[lines.length - 1].lineNum : 1;
  if (out.length > 0 && out[out.length - 1].type !== 'NEWLINE') {
    out.push({ type: 'NEWLINE', value: '\n', line: lastLine, col: 1 });
  }
  while (indentStack.length > 1) {
    indentStack.pop();
    out.push({ type: 'DEDENT', value: '', line: lastLine, col: 1 });
  }

  out.push({ type: 'EOF', value: '', line: lastLine, col: 1 });

  return { tokens: out, version, errors };
}
