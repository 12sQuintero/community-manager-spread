import { actsClient, assembleActs, type ActPlan, type WebglOptions } from "@cms/ai";
import { probeWebgl, webglChrome } from "@cms/renderer";
import { REPAIRS } from "./admin-webgl-store.js";

type Emit = (e: Record<string, unknown>) => void;

/** Prueba una parte y, si falla, pide al modelo que corrija SOLO esa parte (máx. REPAIRS rondas). */
async function untilClean(
  code: string,
  test: (c: string) => Promise<string[]>,
  fix: (c: string, errors: string[]) => Promise<string>,
  onRepair: (round: number, errors: string[]) => void
) {
  let cur = code;
  let errors = await test(cur);
  let rounds = 0;
  while (errors.length && rounds < REPAIRS) {
    rounds++;
    onRepair(rounds, errors);
    const prev = cur;
    cur = await fix(cur, errors).catch(() => prev);
    errors = await test(cur);
  }
  return { code: cur, errors, rounds };
}

/**
 * Modo «por actos» (historias largas): plan JSON → mundo → un acto por llamada, en secuencia. Cada parte se prueba montada
 * con las anteriores en el navegador aislado y se corrige sola; nuestro código monta la página final (`assembleActs`).
 */
export async function produceActs(prompt: string, opts: WebglOptions, emit: Emit, gpu = false) {
  let label: Record<string, unknown> = { step: "plan" };
  const ai = actsClient(opts, (p) => emit({ ...label, ...p }));
  const { plan, stats } = await ai.plan(prompt);
  const parts = plan.acts.length;
  const chrome = !!webglChrome();
  const check = (part: number, world: string, acts: string[]) => {
    emit({ step: "probe", part, parts });
    return chrome ? probeWebgl(assembleActs(plan, world, acts), { gpu }) : Promise.resolve([]);
  };
  const repair = (part: number) => (round: number, errors: string[]) =>
    emit({ step: "repair", round, part, parts, errors });

  label = { step: "world", parts };
  const w = await untilClean(
    await ai.world(plan),
    (c) => check(0, c, []),
    (c, errors) => ai.world(plan, { code: c, errors }),
    repair(0)
  );
  let repairs = w.rounds;
  const acts: string[] = [];
  let errors = w.errors;
  // errores que ya traía lo anterior (mundo o actos previos sin arreglar): no se le piden a cada acto nuevo, que solo
  // gastaría llamadas al modelo intentando corregir lo que no es suyo
  let known = new Set(w.errors);
  for (let i = 0; i < parts; i++) {
    label = { step: "act", part: i + 1, parts };
    const write = () => ai.act(plan, w.code, i, acts[i - 1]);
    const prior = known;
    const a = await untilClean(
      await write().catch(write),
      async (c) => (await check(i + 1, w.code, [...acts, c])).filter((e) => !prior.has(e)),
      (c, errs) => ai.act(plan, w.code, i, acts[i - 1], { code: c, errors: errs }),
      repair(i + 1)
    );
    repairs += a.rounds;
    errors = [...prior, ...a.errors];
    known = new Set(errors);
    acts.push(a.code);
  }
  return { html: assembleActs(plan, w.code, acts), stats, repairs, errors, plan: summary(plan) };
}

const summary = (p: ActPlan) => ({ title: p.title, duration: p.duration, acts: p.acts.map((a) => a.title) });
