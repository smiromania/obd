// Small arithmetic parser for user formulas such as ((A*256)+B)/4. Never uses eval.
export type Compiled = (bytes: number[]) => number

const FUNCS: Record<string, (...a: number[]) => number> = {
  SIGNED: (x) => (x > 127 ? x - 256 : x),
  SIGNED16: (x) => (x > 32767 ? x - 65536 : x),
  INT16: (a, b) => a * 256 + b,
  BIT: (x, n) => (x >> n) & 1,
  ABS: Math.abs, MIN: Math.min, MAX: Math.max, SQRT: Math.sqrt, ROUND: Math.round, LOG10: Math.log10,
}
type Node = (b: number[]) => number

export function compile(source: string): Compiled {
  const tokens = source.toUpperCase().match(/\d+\.?\d*|\.\d+|[A-Z][A-Z0-9]*|<<|>>|[-+*/%&|^(),]|\S/g) ?? []
  if (!tokens.length) throw new Error('empty')
  if (tokens.length > 200) throw new Error('too long')
  let i = 0
  const peek = () => tokens[i]
  const eat = (t?: string) => {
    if (t && tokens[i] !== t) throw new Error(`expected ${t}`)
    return tokens[i++]
  }
  const LEVELS: string[][] = [['|'], ['^'], ['&'], ['<<', '>>'], ['+', '-'], ['*', '/', '%']]
  const OPS: Record<string, (a: number, b: number) => number> = {
    '|': (a, b) => a | b, '^': (a, b) => a ^ b, '&': (a, b) => a & b, '<<': (a, b) => a << b, '>>': (a, b) => a >> b,
    '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b,
  }
  const binary = (level: number): Node => {
    if (level === LEVELS.length) return unary()
    let left = binary(level + 1)
    while (LEVELS[level].includes(peek())) {
      const op = OPS[eat()]
      const a = left
      const right = binary(level + 1)
      left = (b) => op(a(b), right(b))
    }
    return left
  }
  const unary = (): Node => {
    if (peek() === '-') {
      eat()
      const n = unary()
      return (b) => -n(b)
    }
    return atom()
  }
  const atom = (): Node => {
    const t = eat()
    if (t === undefined) throw new Error('unexpected end')
    if (t === '(') {
      const n = binary(0)
      eat(')')
      return n
    }
    if (/^[\d.]/.test(t)) {
      const v = Number(t)
      return () => v
    }
    if (Object.hasOwn(FUNCS, t)) {
      eat('(')
      const args = [binary(0)]
      while (peek() === ',') {
        eat()
        args.push(binary(0))
      }
      eat(')')
      return (b) => FUNCS[t](...args.map((a) => a(b)))
    }
    if (/^[A-Z]{1,2}$/.test(t)) {
      const idx = t.length === 1 ? t.charCodeAt(0) - 65 : (t.charCodeAt(0) - 64) * 26 + t.charCodeAt(1) - 65
      return (b) => (idx < b.length ? b[idx] : NaN)
    }
    throw new Error(`unknown ${t}`)
  }
  const root = binary(0)
  if (i !== tokens.length) throw new Error(`unexpected ${tokens[i]}`)
  return root
}
