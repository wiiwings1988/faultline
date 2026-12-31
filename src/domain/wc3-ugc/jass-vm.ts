import {
  isJassHandle,
  makeJassCodeRef,
  type JassExpr,
  type JassFuncDecl,
  type JassProgram,
  type JassStmt,
  type JassValue,
} from './jass-ast.ts'

export type JassEventContext = {
  readonly triggerId?: number
  readonly eventId?: number
  readonly triggerUnitId?: number
  readonly dyingUnitId?: number
  readonly dyingDestructableId?: number
  readonly killingUnitId?: number
  readonly attackerUnitId?: number
  readonly attackedUnitId?: number
  readonly eventDamage?: number
  readonly damageSourceId?: number
  readonly spellUnitId?: number
  readonly spellAbilityId?: number
  readonly spellTargetUnitId?: number
  readonly spellTargetItemId?: number
  readonly spellTargetDestructableId?: number
  readonly spellTargetLoc?: {readonly x: number, readonly y: number}
  readonly issuedOrderId?: number
  readonly orderPoint?: {readonly x: number, readonly y: number}
  readonly orderTargetUnitId?: number
  readonly orderTargetItemId?: number
  readonly orderTargetDestructableId?: number
  readonly manipulatedItemId?: number
  readonly soldUnitId?: number
  readonly soldItemId?: number
  readonly sellingUnitId?: number
  readonly changingUnitId?: number
  readonly prevOwnerPlayerId?: number
  readonly summonedUnitId?: number
  readonly summoningUnitId?: number
  readonly learnedSkillId?: number
  readonly researchedTechId?: number
  readonly constructedUnitId?: number
  readonly trainedUnitId?: number
  readonly trainedUnitTypeId?: number
  readonly buyingUnitId?: number
  readonly orderedUnitId?: number
  readonly transportUnitId?: number
  readonly loadedUnitId?: number
  readonly eventTargetUnitId?: number
  readonly expiredTimerId?: number
  readonly clickedButtonId?: number
  readonly clickedDialogId?: number
  readonly chatPlayerId?: number
  readonly chatString?: string
  readonly chatMatched?: string
  readonly triggerPlayerId?: number
}

export class JassSleepSignal {
  readonly delayTicks: number
  constructor(delayTicks: number) {
    this.delayTicks = delayTicks
  }
}

export type JassNativeFn = (args: readonly JassValue[], vm: JassVm) => JassValue

type BlockCursor = {
  readonly stmts: readonly JassStmt[]
  pc: number
  readonly isLoop: boolean
}

type CallFrame = {
  readonly func: JassFuncDecl
  readonly locals: Map<string, JassValue>
  readonly localTypes: Map<string, string>
  readonly arrays: Map<string, Map<number, JassValue>>
  readonly arrayTypes: Map<string, string>
  readonly blocks: BlockCursor[]
}

export type JassCoroutine = {
  wakeTick: number
  readonly frames: CallFrame[]
  readonly context: JassEventContext
}

function defaultForType(typeName: string): JassValue {
  if (typeName === 'integer' || typeName === 'real') return 0
  if (typeName === 'boolean') return false
  if (typeName === 'string') return ''
  return null
}

function valuesEqual(a: JassValue, b: JassValue): boolean {
  if (a === b) return true
  if (a === null || b === null) return a === null && b === null
  if (isJassHandle(a) && isJassHandle(b)) return a.kind === b.kind && a.id === b.id
  if (typeof a === 'number' && typeof b === 'number') return a === b
  return false
}

function asNum(v: JassValue): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

function asBool(v: JassValue): boolean {
  return Boolean(v)
}

const MAX_OPS_PER_TICK = 450_000
const MAX_CALL_DEPTH = 96

const REAL_RETURN_NATIVES = new Set([
  'I2R', 'S2R', 'Deg2Rad', 'Rad2Deg',
  'Sin', 'Cos', 'Tan', 'Asin', 'Acos', 'Atan', 'Atan2',
  'SinBJ', 'CosBJ', 'TanBJ', 'AsinBJ', 'AcosBJ', 'AtanBJ', 'Atan2BJ',
  'SquareRoot', 'Pow', 'RAbsBJ', 'RMinBJ', 'RMaxBJ', 'RSignBJ', 'ModuloReal',
  'GetRandomReal', 'GetRandomDirectionDeg', 'GetRandomPercentageBJ',
  'DistanceBetweenPoints', 'AngleBetweenPoints',
  'GetUnitX', 'GetUnitY', 'GetUnitFacing', 'GetUnitMoveSpeed', 'GetUnitDefaultMoveSpeed',
  'GetUnitAcquireRange', 'GetUnitDefaultAcquireRange', 'GetUnitTurnSpeed', 'GetUnitDefaultTurnSpeed',
  'GetUnitPropWindow', 'GetUnitDefaultPropWindow', 'GetUnitDefaultPropWindowBJ',
  'GetUnitFlyHeight', 'GetUnitDefaultFlyHeight', 'GetUnitState', 'GetUnitStateSwap',
  'GetUnitStatePercent', 'GetUnitLifePercent', 'GetUnitManaPercent',
  'GetWidgetLife', 'GetWidgetX', 'GetWidgetY',
  'GetItemX', 'GetItemY', 'GetItemLifeBJ',
  'GetDestructableLife', 'GetDestructableMaxLife', 'GetDestructableX', 'GetDestructableY',
  'GetLocationX', 'GetLocationY', 'GetLocationZ',
  'GetRectCenterX', 'GetRectCenterY', 'GetRectMinX', 'GetRectMinY', 'GetRectMaxX', 'GetRectMaxY',
  'TimerGetElapsed', 'TimerGetRemaining', 'TimerGetTimeout',
  'GetEventDamage', 'GetTimeOfDay', 'GetFloatGameState', 'GetTimeOfDayScale', 'GetTimeOfDayScalePercentBJ',
  'LoadReal', 'LoadRealBJ', 'GetStoredReal',
  'WaygateGetDestinationX', 'WaygateGetDestinationY',
  'GetCameraField', 'GetCameraTargetPositionX', 'GetCameraTargetPositionY', 'GetCameraTargetPositionZ',
  'GetCameraEyePositionX', 'GetCameraEyePositionY', 'GetCameraEyePositionZ',
  'CameraSetupGetField', 'CameraSetupGetFieldSwap', 'CameraSetupGetDestPositionX', 'CameraSetupGetDestPositionY',
  'GetPlayerHandicap', 'GetPlayerHandicapBJ', 'GetPlayerHandicapXP', 'GetPlayerHandicapXPBJ',
  'TextTagSize2Height', 'GetSoundDurationBJ',
])

/**
 * Deterministic 20Hz JASS Virtual Machine.
 * Supports TriggerSleepAction coroutine suspension/resumption across ticks
 * without JavaScript microtasks, timers, or wall-clock dependencies.
 */
export class JassVm {
  readonly globals = new Map<string, JassValue>()
  readonly globalTypes = new Map<string, string>()
  readonly globalArrays = new Map<string, Map<number, JassValue>>()
  readonly globalArrayTypes = new Map<string, string>()
  readonly functions = new Map<string, JassFuncDecl>()
  readonly natives = new Map<string, JassNativeFn>()
  readonly runtimeErrors: string[] = []

  private recordRuntimeError(where: string, err: unknown): void {
    if (this.runtimeErrors.length >= 32) return
    const msg = err instanceof Error ? err.message : String(err)
    this.runtimeErrors.push(`${where}: ${msg}`)
  }

  private readonly sleeping: JassCoroutine[] = []
  private readonly contextStack: JassEventContext[] = [{}]
  readonly enumUnitStack: (number | undefined)[] = []
  readonly enumPlayerStack: (number | undefined)[] = []
  readonly enumItemStack: (number | undefined)[] = []
  readonly enumDestructableStack: (number | undefined)[] = []
  readonly filterUnitStack: (number | undefined)[] = []
  readonly filterPlayerStack: (number | undefined)[] = []
  readonly filterDestructableStack: (number | undefined)[] = []
  readonly filterItemStack: (number | undefined)[] = []

  private opsRemaining = MAX_OPS_PER_TICK
  private allowSleep = false

  get currentContext(): JassEventContext {
    return this.contextStack[this.contextStack.length - 1] ?? {}
  }

  resetOpBudget(limit = MAX_OPS_PER_TICK): void {
    this.opsRemaining = limit
  }

  consumeOps(cost: number): boolean {
    this.opsRemaining -= Math.max(0, cost)
    return this.opsRemaining > 0
  }

  registerNative(name: string, fn: JassNativeFn): void {
    this.natives.set(name, fn)
  }

  setGlobal(name: string, value: JassValue, typeName = 'integer'): void {
    this.globalTypes.set(name, typeName)
    this.globals.set(name, value)
  }

  getGlobal(name: string): JassValue {
    return this.globals.has(name) ? this.globals.get(name)! : null
  }

  defineGlobalArray(name: string, typeName = 'handle'): void {
    if (!this.globalArrays.has(name)) {
      this.globalArrays.set(name, new Map())
      this.globalArrayTypes.set(name, typeName)
    }
  }

  getGlobalArray(name: string, index: number): JassValue {
    const arr = this.globalArrays.get(name)
    if (!arr) return null
    if (arr.has(index)) return arr.get(index)!
    return defaultForType(this.globalArrayTypes.get(name) ?? 'handle')
  }

  setGlobalArray(name: string, index: number, value: JassValue): void {
    let arr = this.globalArrays.get(name)
    if (!arr) {
      arr = new Map()
      this.globalArrays.set(name, arr)
    }
    arr.set(index, value)
  }

  loadProgram(program: JassProgram): void {
    for (const [name, fn] of program.functions) {
      this.functions.set(name, fn)
    }
    for (const g of program.globals) {
      if (g.isArray) {
        this.defineGlobalArray(g.name, g.typeName)
      } else {
        this.globalTypes.set(g.name, g.typeName)
        const val = g.init ? this.evalExpr(g.init, undefined) : defaultForType(g.typeName)
        this.globals.set(g.name, val)
      }
    }
  }

  /** Evaluate a JASS boolean condition / filter callback synchronously (sleep forbidden). */
  evalCondition(fnName: string, ctx?: JassEventContext): boolean {
    if (!fnName) return true
    const prevAllow = this.allowSleep
    this.allowSleep = false
    if (ctx) this.contextStack.push(ctx)
    try {
      const res = this.callSync(fnName, [])
      return asBool(res)
    } catch (err) {
      if (!(err instanceof JassSleepSignal)) this.recordRuntimeError(`cond:${fnName}`, err)
      return false
    } finally {
      if (ctx) this.contextStack.pop()
      this.allowSleep = prevAllow
    }
  }

  /** Run a JASS callback synchronously (e.g. `config()`, `ForGroup`, `ForForce`). */
  runSync(fnName: string, args: readonly JassValue[] = [], ctx?: JassEventContext): JassValue {
    const prevAllow = this.allowSleep
    this.allowSleep = false
    if (ctx) this.contextStack.push(ctx)
    try {
      return this.callSync(fnName, args)
    } catch (err) {
      if (!(err instanceof JassSleepSignal)) this.recordRuntimeError(`sync:${fnName}`, err)
      return null
    } finally {
      if (ctx) this.contextStack.pop()
      this.allowSleep = prevAllow
    }
  }

  /** Launch a trigger action or `main()` that may suspend on `TriggerSleepAction` / `PolledWait`. */
  spawnAction(fnName: string, ctx: JassEventContext, currentTick: number): void {
    const native = this.natives.get(fnName)
    if (native) {
      this.contextStack.push(ctx)
      try { native([], this) } finally { this.contextStack.pop() }
      return
    }
    const func = this.functions.get(fnName)
    if (!func) return
    const frame = this.createCallFrame(func, [])
    const thread: JassCoroutine = {
      wakeTick: currentTick,
      frames: [frame],
      context: ctx,
    }
    this.driveCoroutine(thread, currentTick)
  }

  /** Resume all sleeping coroutines whose wakeTick has arrived. */
  stepSleeping(currentTick: number): void {
    if (!this.sleeping.length) return
    const ready: JassCoroutine[] = []
    for (let i = 0; i < this.sleeping.length;) {
      if (this.sleeping[i].wakeTick <= currentTick) {
        ready.push(this.sleeping.splice(i, 1)[0])
      } else {
        i++
      }
    }
    for (const co of ready) {
      this.driveCoroutine(co, currentTick)
    }
  }

  requestSleep(delayTicks: number): never {
    if (this.allowSleep) {
      throw new JassSleepSignal(Math.max(1, delayTicks))
    }
    // Inside a non-sleepable sync callback, treat wait as immediate no-op return.
    throw new JassSleepSignal(0)
  }

  private driveCoroutine(co: JassCoroutine, currentTick: number): void {
    const prevAllow = this.allowSleep
    this.allowSleep = true
    this.contextStack.push(co.context)
    try {
      while (co.frames.length > 0) {
        if (--this.opsRemaining <= 0) return
        const top = co.frames[co.frames.length - 1]
        if (!top.blocks.length) {
          co.frames.pop()
          continue
        }
        const blk = top.blocks[top.blocks.length - 1]
        if (blk.pc >= blk.stmts.length) {
          if (blk.isLoop) {
            blk.pc = 0
          } else {
            top.blocks.pop()
          }
          continue
        }
        const stmt = blk.stmts[blk.pc++]
        try {
          const outcome = this.execStmtInCoroutine(stmt, top, co)
          if (outcome === 'returned') {
            co.frames.pop()
          }
        } catch (sig) {
          if (sig instanceof JassSleepSignal) {
            if (sig.delayTicks > 0) {
              co.wakeTick = currentTick + sig.delayTicks
              this.sleeping.push(co)
              return
            }
          } else {
            // Fault isolation: record and drop broken trigger thread without crashing the match.
            this.recordRuntimeError(`co:${top.func.name}`, sig)
            return
          }
        }
      }
    } finally {
      this.contextStack.pop()
      this.allowSleep = prevAllow
    }
  }

  private execStmtInCoroutine(
    stmt: JassStmt,
    frame: CallFrame,
    co: JassCoroutine,
  ): 'next' | 'returned' {
    switch (stmt.kind) {
      case 'local': {
        if (stmt.isArray) {
          frame.arrays.set(stmt.name, new Map())
          frame.arrayTypes.set(stmt.name, stmt.typeName)
        } else {
          frame.localTypes.set(stmt.name, stmt.typeName)
          const v = stmt.init ? this.evalExpr(stmt.init, frame) : defaultForType(stmt.typeName)
          frame.locals.set(stmt.name, v)
        }
        return 'next'
      }
      case 'set': {
        const v = this.evalExpr(stmt.value, frame)
        this.assignVar(stmt.name, v, frame)
        return 'next'
      }
      case 'set_index': {
        const idx = Math.trunc(asNum(this.evalExpr(stmt.index, frame)))
        const v = this.evalExpr(stmt.value, frame)
        this.assignArray(stmt.name, idx, v, frame)
        return 'next'
      }
      case 'call': {
        const evalArgs = stmt.args.map(a => this.evalExpr(a, frame))
        const subFunc = this.functions.get(stmt.name)
        // Push user void-call frame onto coroutine stack so nested PolledWait / TriggerSleepAction can suspend!
        if (subFunc && co.frames.length < MAX_CALL_DEPTH) {
          co.frames.push(this.createCallFrame(subFunc, evalArgs))
          return 'next'
        }
        const native = this.natives.get(stmt.name)
        if (native) native(evalArgs, this)
        return 'next'
      }
      case 'if': {
        for (const br of stmt.branches) {
          if (asBool(this.evalExpr(br.cond, frame))) {
            frame.blocks.push({stmts: br.body, pc: 0, isLoop: false})
            return 'next'
          }
        }
        if (stmt.elseBody) {
          frame.blocks.push({stmts: stmt.elseBody, pc: 0, isLoop: false})
        }
        return 'next'
      }
      case 'loop': {
        frame.blocks.push({stmts: stmt.body, pc: 0, isLoop: true})
        return 'next'
      }
      case 'exitwhen': {
        if (asBool(this.evalExpr(stmt.cond, frame))) {
          while (frame.blocks.length > 0) {
            const popped = frame.blocks.pop()!
            if (popped.isLoop) break
          }
        }
        return 'next'
      }
      case 'return': {
        if (stmt.value) this.evalExpr(stmt.value, frame)
        return 'returned'
      }
    }
  }

  private createCallFrame(func: JassFuncDecl, args: readonly JassValue[]): CallFrame {
    const locals = new Map<string, JassValue>()
    const localTypes = new Map<string, string>()
    for (let i = 0; i < func.params.length; i++) {
      const p = func.params[i]
      localTypes.set(p.name, p.typeName)
      locals.set(p.name, i < args.length ? args[i] : defaultForType(p.typeName))
    }
    return {
      func,
      locals,
      localTypes,
      arrays: new Map(),
      arrayTypes: new Map(),
      blocks: [{stmts: func.body, pc: 0, isLoop: false}],
    }
  }

  private callSync(name: string, args: readonly JassValue[], depth = 0): JassValue {
    if (--this.opsRemaining <= 0 || depth > MAX_CALL_DEPTH) return null
    const native = this.natives.get(name)
    if (native) {
      try {
        return native(args, this)
      } catch (sig) {
        if (sig instanceof JassSleepSignal) {
          if (this.allowSleep) throw sig
          return null
        }
        this.recordRuntimeError(`native:${name}`, sig)
        return null
      }
    }
    const func = this.functions.get(name)
    if (!func) return null
    const frame = this.createCallFrame(func, args)
    const res = this.runBlockSync(func.body, frame, depth)
    return res.kind === 'return' ? res.value : defaultForType(func.returnType)
  }

  private runBlockSync(
    stmts: readonly JassStmt[],
    frame: CallFrame,
    depth: number,
  ): {kind: 'ok'} | {kind: 'exit'} | {kind: 'return', value: JassValue} {
    for (let i = 0; i < stmts.length; i++) {
      if (--this.opsRemaining <= 0) return {kind: 'return', value: null}
      const stmt = stmts[i]
      switch (stmt.kind) {
        case 'local': {
          if (stmt.isArray) {
            frame.arrays.set(stmt.name, new Map())
            frame.arrayTypes.set(stmt.name, stmt.typeName)
          } else {
            frame.localTypes.set(stmt.name, stmt.typeName)
            const v = stmt.init ? this.evalExpr(stmt.init, frame, depth) : defaultForType(stmt.typeName)
            frame.locals.set(stmt.name, v)
          }
          break
        }
        case 'set': {
          const v = this.evalExpr(stmt.value, frame, depth)
          this.assignVar(stmt.name, v, frame)
          break
        }
        case 'set_index': {
          const idx = Math.trunc(asNum(this.evalExpr(stmt.index, frame, depth)))
          const v = this.evalExpr(stmt.value, frame, depth)
          this.assignArray(stmt.name, idx, v, frame)
          break
        }
        case 'call': {
          const evalArgs = stmt.args.map(a => this.evalExpr(a, frame, depth))
          this.callSync(stmt.name, evalArgs, depth + 1)
          break
        }
        case 'if': {
          let matched = false
          for (const br of stmt.branches) {
            if (asBool(this.evalExpr(br.cond, frame, depth))) {
              matched = true
              const r = this.runBlockSync(br.body, frame, depth)
              if (r.kind !== 'ok') return r
              break
            }
          }
          if (!matched && stmt.elseBody) {
            const r = this.runBlockSync(stmt.elseBody, frame, depth)
            if (r.kind !== 'ok') return r
          }
          break
        }
        case 'loop': {
          while (this.opsRemaining > 0) {
            if (--this.opsRemaining <= 0) return {kind: 'return', value: null}
            const r = this.runBlockSync(stmt.body, frame, depth)
            if (r.kind === 'exit') break
            if (r.kind === 'return') return r
          }
          break
        }
        case 'exitwhen': {
          if (asBool(this.evalExpr(stmt.cond, frame, depth))) return {kind: 'exit'}
          break
        }
        case 'return': {
          const val = stmt.value ? this.evalExpr(stmt.value, frame, depth) : null
          return {kind: 'return', value: val}
        }
      }
    }
    return {kind: 'ok'}
  }

  private readVar(name: string, frame?: CallFrame): JassValue {
    if (frame?.locals.has(name)) return frame.locals.get(name)!
    if (this.globals.has(name)) return this.globals.get(name)!
    return 0
  }

  private assignVar(name: string, val: JassValue, frame?: CallFrame): void {
    const typeName = frame?.localTypes.get(name) ?? this.globalTypes.get(name)
    const coerced = typeName === 'integer' && typeof val === 'number' ? Math.trunc(val) : val
    if (frame?.locals.has(name)) {
      frame.locals.set(name, coerced)
    } else {
      this.globals.set(name, coerced)
    }
  }

  private readArray(name: string, index: number, frame?: CallFrame): JassValue {
    if (index < 0 || index > 32768) return null
    if (frame?.arrays.has(name)) {
      const arr = frame.arrays.get(name)!
      return arr.has(index) ? arr.get(index)! : defaultForType(frame.arrayTypes.get(name) ?? 'handle')
    }
    const arr = this.globalArrays.get(name)
    if (!arr) return 0
    return arr.has(index) ? arr.get(index)! : defaultForType(this.globalArrayTypes.get(name) ?? 'handle')
  }

  private assignArray(name: string, index: number, val: JassValue, frame?: CallFrame): void {
    if (index < 0 || index > 32768) return
    if (frame?.arrays.has(name)) {
      const typeName = frame.arrayTypes.get(name)
      const coerced = typeName === 'integer' && typeof val === 'number' ? Math.trunc(val) : val
      frame.arrays.get(name)!.set(index, coerced)
      return
    }
    const typeName = this.globalArrayTypes.get(name)
    const coerced = typeName === 'integer' && typeof val === 'number' ? Math.trunc(val) : val
    this.setGlobalArray(name, index, coerced)
  }

  private isRealExpr(expr: JassExpr, frame?: CallFrame): boolean {
    switch (expr.op) {
      case 'lit': return Boolean(expr.isReal)
      case 'var': return (frame?.localTypes.get(expr.name) ?? this.globalTypes.get(expr.name)) === 'real'
      case 'index': return (frame?.arrayTypes.get(expr.name) ?? this.globalArrayTypes.get(expr.name)) === 'real'
      case 'code': return false
      case 'unary': return expr.operator !== 'not' && this.isRealExpr(expr.arg, frame)
      case 'call': {
        const fn = this.functions.get(expr.name)
        if (fn) return fn.returnType === 'real'
        return REAL_RETURN_NATIVES.has(expr.name)
      }
      case 'binary':
        if (expr.operator === '+' || expr.operator === '-' || expr.operator === '*' || expr.operator === '/') {
          return this.isRealExpr(expr.left, frame) || this.isRealExpr(expr.right, frame)
        }
        return false
    }
  }

  private evalExpr(expr: JassExpr, frame?: CallFrame, depth = 0): JassValue {
    switch (expr.op) {
      case 'lit': return expr.value
      case 'var': return this.readVar(expr.name, frame)
      case 'code': return makeJassCodeRef(expr.fnName)
      case 'index': {
        const idx = Math.trunc(asNum(this.evalExpr(expr.index, frame, depth)))
        return this.readArray(expr.name, idx, frame)
      }
      case 'call': {
        const evalArgs = expr.args.map(a => this.evalExpr(a, frame, depth))
        return this.callSync(expr.name, evalArgs, depth + 1)
      }
      case 'unary': {
        const v = this.evalExpr(expr.arg, frame, depth)
        if (expr.operator === 'not') return !asBool(v)
        if (expr.operator === '-') return -asNum(v)
        return asNum(v)
      }
      case 'binary': {
        if (expr.operator === 'and') {
          return asBool(this.evalExpr(expr.left, frame, depth)) && asBool(this.evalExpr(expr.right, frame, depth))
        }
        if (expr.operator === 'or') {
          return asBool(this.evalExpr(expr.left, frame, depth)) || asBool(this.evalExpr(expr.right, frame, depth))
        }
        const l = this.evalExpr(expr.left, frame, depth)
        const r = this.evalExpr(expr.right, frame, depth)
        switch (expr.operator) {
          case '==': return valuesEqual(l, r)
          case '!=': return !valuesEqual(l, r)
          case '<': return asNum(l) < asNum(r)
          case '<=': return asNum(l) <= asNum(r)
          case '>': return asNum(l) > asNum(r)
          case '>=': return asNum(l) >= asNum(r)
          case '+': {
            if (typeof l === 'string' || typeof r === 'string') {
              return (l === null ? '' : String(l)) + (r === null ? '' : String(r))
            }
            return asNum(l) + asNum(r)
          }
          case '-': return asNum(l) - asNum(r)
          case '*': return asNum(l) * asNum(r)
          case '/': {
            const denom = asNum(r)
            if (denom === 0) return 0
            const q = asNum(l) / denom
            // In WC3 JASS, integer / integer performs truncating integer division (`x - (x / n) * n` modulo idiom).
            return !this.isRealExpr(expr.left, frame) && !this.isRealExpr(expr.right, frame)
              ? Math.trunc(q)
              : q
          }
        }
      }
    }
  }
}
