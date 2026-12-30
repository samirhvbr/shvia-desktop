import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountKey, claudeWindows, codexWindows, continuation, renewal } from "./quota.mjs";

const session = "f61ac3de-58a5-4d77-a8d3-99568ed5fc43";
const attempt = "one-authorization";
const text = "Continue the interrupted development task in this session.";
const input = { type: "user", text: "Original request" };
const reset = Math.floor(Date.now() / 1000) - 30;

const fakeClaude = `
import { readFileSync, appendFileSync } from "node:fs";
const state = () => JSON.parse(readFileSync("state.json"));
let journalChanged = false;
export async function getSessionInfo(sessionId, {dir}) {
  return { sessionId, cwd: dir, lastModified: state().changed || journalChanged ? 22 : 11 };
}
export function query({ prompt, options }) {
  // The published SDK updates the journal on resume even before it receives a prompt.
  if (options.resume && state().touchOnResume) journalChanged = true;
  if (prompt === "") appendFileSync("calls.jsonl", JSON.stringify({content:prompt})+"\\n");
  const account = () => {
    if (options.resume && state().resumeAccount) return state().resumeAccount;
    if (options.env?.CLAUDE_CONFIG_DIR && state().meterAccount) return state().meterAccount;
    return state().account;
  };
  return {
    accountInfo: async () => ({ email: account(), apiProvider: "firstParty", organization: "example", subscriptionType: "Claude Pro" }),
    getUsage: async () => {
      if (state().changeDuringRead) journalChanged = true;
      return {subscription_type:"pro",rate_limits_available:true,rate_limits:state().offline?null:{
        five_hour: state().missing ? null : { utilization:state().used, resets_at:state().reset==null?null:new Date(state().reset*1000).toISOString() },
        seven_day:state().closed || state().weekly!=null ?
          { utilization:state().closed?100:state().weekly,resets_at:new Date(state().weeklyReset*1000).toISOString() }:null
      }};
    },
    close() {},
    async *[Symbol.asyncIterator]() {
      let content=prompt;
      if (typeof prompt !== "string") {
        const {value} = await prompt.next();
        if (!value) return;
        content=value.message.content;
      }
      appendFileSync("calls.jsonl", JSON.stringify({content,resume:options.resume,budget:options.maxBudgetUsd})+"\\n");
      yield {type:"system",subtype:"init",session_id:state().session,model:"test"};
      if (!options.resume) {
        yield { type:"rate_limit_event",rate_limit_info:{status:"rejected",rateLimitType:"five_hour",resetsAt:state().reset} };
        yield { type:"assistant",error:state().error || "rate_limit" };
        yield { type:"result",subtype:"success",is_error:true,total_cost_usd:0.12,result:"Limit" };
        throw new Error("Claude Code returned an error result: Limit");
      } else {
        if(state().requestStop){
          const decision=await options.hooks.Stop[0].hooks[0]({});
          if(decision.decision==="block") throw new Error("Iteration cap ignored");
        }
        yield { type:"result",subtype:"success",total_cost_usd:0.21,result:"Done" };
      }
    },
  };
}`;

const fakeCodex = `#!${process.execPath}
const { readFileSync,appendFileSync }=require("node:fs");
const state=()=>JSON.parse(readFileSync("state.json"));
const send = o => process.stdout.write(JSON.stringify(o)+"\\n");
require("node:readline").createInterface({input:process.stdin}).on("line",raw=>{
  const {id,method,params} = JSON.parse(raw);
  const answer = result => send({id,result});
  const s=state();
  const thread={id:s.session,cwd:process.cwd(),ephemeral:false,modelProvider:"openai",status:{type:"idle"},
    turns:[{id:s.changed?"different":"failed-id",status:"failed",error:{codexErrorInfo:"usageLimitExceeded"},completedAt:10}]};
  if(method==="initialize") return answer({});
  if(method==="command/exec") return answer({exitCode:JSON.stringify(params.command).includes("shvia-sandbox-controle")?0:2});
  const policy={model:"test",modelProvider:"openai",cwd:process.cwd(),approvalPolicy:"on-request",approvalsReviewer:"user"};
  const sandbox={type:"workspaceWrite",writableRoots:[],networkAccess:false,excludeTmpdirEnvVar:false,excludeSlashTmp:false};
  if(method==="thread/start" || method==="thread/resume") {
    if(method==="thread/resume" && params.threadId!==s.session) process.exit(4);
    return answer({thread,...policy,model:params.model,approvalPolicy:params.approvalPolicy,sandbox,...s.policy});
  }
  if(method==="thread/read") {
    if(s.settings) send({method:"thread/settings/updated",params:{
      threadId:s.settingsThread || s.session,threadSettings:{...policy,sandboxPolicy:sandbox,...s.settings}
    }});
    return answer({thread});
  }
  if(method==="account/read") return answer({account:{type:"chatgpt",email:s.account,planType:"plus"}});
  if(method==="account/rateLimits/read") return answer({rateLimits:{planType:"plus",
    secondary:s.closed || s.weekly!=null ? {windowDurationMins:10080,usedPercent:s.closed?100:s.weekly,resetsAt:s.weeklyReset}:null,
    primary:s.missing?null:{
    windowDurationMins:300,usedPercent:s.used,resetsAt:s.reset}}});
  if(method==="turn/start") {
    const content=params.input[0].text;
    appendFileSync("calls.jsonl",JSON.stringify({content,resume:params.threadId})+"\\n");
    answer({turn:{id:"failed-id"}});
    if(content==="Original request") send({method:"account/rateLimits/updated",params:{rateLimits:{
      limitId:"codex",rateLimitReachedType:s.denial || "rate_limit_reached"
    }}});
    if(content==="Original request") return send({method:"error",params:{threadId:s.session,turnId:"failed-id",willRetry:false,
      error:{message:"Limit",codexErrorInfo:s.error || "usageLimitExceeded"}}});
    return send({method:"turn/completed",params:{threadId:s.session,turn:{status:"completed"}}});
  }
  process.exit(5);
});`;

function sandbox(t, engine) {
  const home = mkdtempSync(join(tmpdir(), "code-quota-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const state = { account: "demo@example.invalid", session, reset, weeklyReset: reset + 7200, used: 100 };
  const update = patch => writeFileSync(join(home, "state.json"), JSON.stringify(Object.assign(state, patch)));
  update({});
  const base = join(home, "claude-runner");
  mkdirSync(base);
  for (const file of readdirSync(new URL("./", import.meta.url))) {
    if (file.endsWith(".mjs") && !file.endsWith(".test.mjs")) copyFileSync(new URL(file, import.meta.url), join(base, file));
  }
  const sdk = join(base, "node_modules", "@anthropic-ai", "claude-agent-sdk");
  mkdirSync(sdk, {recursive:true});
  writeFileSync(join(sdk, "package.json"), JSON.stringify({type:"module",main:"index.mjs"}));
  writeFileSync(join(sdk, "index.mjs"), fakeClaude);
  const binary = join(home, "codex");
  writeFileSync(binary, fakeCodex, {mode:0o755});
  const calls = () => existsSync(join(home, "calls.jsonl"))
    ? readFileSync(join(home, "calls.jsonl"), "utf8").trim().split("\n").map(line=>JSON.parse(line)) : [];
  function open(args=[]) {
    const runner = engine === "claude" ? join(base,"claude-runner.mjs") : fileURLToPath(new URL("../codex-runner/codex-runner.mjs",import.meta.url));
    const child = spawn(process.execPath, [runner,"--cwd",home,"--model","test","--quota-new-turn",...args], {
      cwd:home, env:{HOME:home,USERPROFILE:home,SHVIA_CODEX_BIN:binary,SHVIA_AI_MEMORY:"0"},
    });
    t.after(() => { if (child.exitCode == null) child.kill(); });
    let stderr = "";
    child.stderr.on("data", b => { stderr += b; });
    const reader = createInterface({input:child.stdout})[Symbol.asyncIterator]();
    const send = msg => child.stdin.write(JSON.stringify(msg)+"\n");
    const until = async type => {
      const seen = [];
      for (;;) {
        const {value,done} = await reader.next();
        assert.ok(!done, "runner closed " + stderr + JSON.stringify(seen));
        const ev = JSON.parse(value);
        if (Array.isArray(type) ? type.includes(ev.type) : ev.type===type) return ev;
        seen.push(ev);
      }
    };
    const close = async () => {
      send({type:"exit"});
      assert.equal((await once(child,"exit"))[0],0,stderr);
    };
    const finish = async () => {
      child.stdin.end();
      const events = [];
      for await (const line of reader) events.push(JSON.parse(line));
      return events;
    };
    return {send,until,close,finish};
  }
  return {open,calls,update};
}

for (const level of ["manual", "edit", "auto"]) {
  test("Claude reports the effective " + level + " approval at offer and readiness", {timeout:10000}, async t => {
    const {open, update} = sandbox(t, "claude");
    const client = open(["--aprovacao", level]);
    client.send(input);
    const offer = await client.until("__quota_offer");
    update({used:1, reset:reset+7200});
    client.send({type:"__quota_check", attempt, proof:offer.proof});
    const ready = await client.until("__quota_ready");
    await client.close();
    assert.deepEqual([offer.approval, ready.approval], [level, level]);
  });
}

test("Claude reports the restored process level even if it differs from the offer", {timeout:10000}, async t => {
  const {open, update, calls} = sandbox(t, "claude");
  const first = open(["--aprovacao", "auto"]);
  first.send(input);
  const offer = await first.until("__quota_offer");
  await first.close();
  const next = open(["--aprovacao", "manual"]);
  update({used:1, reset:reset+7200});
  next.send({type:"__quota_restore", proof:offer.proof});
  next.send({type:"__quota_check", attempt, proof:offer.proof});
  const ready = await next.until("__quota_ready");
  await next.close();
  assert.deepEqual([offer.approval, ready.approval], ["auto", "manual"]);
  assert.equal(calls().length, 1);
});

const codexTest = {timeout:10000, skip:process.platform === "win32"};
test("Codex reports its sandbox without echoing the page level", codexTest, async t => {
  const {open, update} = sandbox(t, "codex");
  const first = open(["--aprovacao", "manual"]);
  first.send(input);
  const offer = await first.until("__quota_offer");
  await first.close();
  const next = open(["--aprovacao", "auto"]);
  update({used:1, reset:reset+7200});
  next.send({type:"__quota_restore", proof:offer.proof});
  next.send({type:"__quota_check", attempt, proof:offer.proof});
  const ready = await next.until("__quota_ready");
  await next.close();
  assert.deepEqual([offer.approval, ready.approval], ["sandbox", "sandbox"]);
});

test("Codex needs a confirmed human reviewer and the expected sandbox to offer a wait", codexTest, async t => {
  const {open, update} = sandbox(t, "codex");
  for (const policy of [
    {approvalsReviewer:"auto_review"}, {approvalsReviewer:"guardian_subagent"}, {approvalsReviewer:null},
    {approvalPolicy:"never"}, {sandbox:{type:"dangerFullAccess"}}, {sandbox:{type:"workspaceWrite",networkAccess:true}},
    {sandbox:{type:"workspaceWrite",writableRoots:["/extra"]}},
  ]) {
    update({policy});
    const client = open();
    client.send(input);
    const events = await client.finish();
    assert.ok(events.some(e => e.type === "turn_done"));
    assert.ok(!events.some(e => e.type === "__quota_offer"), JSON.stringify(policy));
  }
});

test("Codex rejects a restored session with a different reviewer", codexTest, async t => {
  const {open, update, calls} = sandbox(t, "codex");
  const first = open();
  first.send(input);
  const {proof} = await first.until("__quota_offer");
  await first.close();
  update({used:1, reset:reset+7200, policy:{approvalsReviewer:"auto_review"}});
  const client = open();
  client.send({type:"__quota_restore", proof});
  client.send({type:"__quota_check", attempt, proof});
  const reply = await client.until(["__quota_ready", "__quota_refused"]);
  await client.close();
  assert.equal(reply.type, "__quota_refused");
  assert.equal(calls().length, 1);
});

test("Codex rejects a policy change during a check on the same thread", codexTest, async t => {
  const {open, update, calls} = sandbox(t, "codex");
  const client = open();
  client.send(input);
  const {proof} = await client.until("__quota_offer");
  update({used:1, reset:reset+7200, settings:{approvalPolicy:"never"}, settingsThread:"unrelated"});
  client.send({type:"__quota_check", attempt, proof});
  await client.until("__quota_ready");
  client.send({type:"__quota_cancel", attempt});
  update({settingsThread:session});
  client.send({type:"__quota_check", attempt, proof});
  const reply = await client.until(["__quota_ready", "__quota_refused"]);
  await client.close();
  assert.equal(reply.type, "__quota_refused");
  assert.equal(calls().length, 1);
});

test("Codex rechecks the reviewer before sending a confirmed continuation", codexTest, async t => {
  const {open, update, calls} = sandbox(t, "codex");
  const client = open();
  client.send(input);
  const {proof} = await client.until("__quota_offer");
  update({used:1, reset:reset+7200, settings:{approvalsReviewer:"user"}});
  client.send({type:"__quota_check", attempt, proof});
  await client.until("__quota_ready");
  update({settings:{approvalsReviewer:"auto_review"}});
  client.send({type:"__quota_commit", attempt, text, expires:Date.now()+10000});
  await client.until("turn_done");
  await client.close();
  assert.equal(calls().length, 1);
});

test("a policy change after readiness prevents the runner from starting", async () => {
  const events = [];
  let approval = "sandbox";
  const control = continuation({enabled:true, emit:e=>events.push(e), idle:()=>true, approval:()=>approval,
    prepare:async()=>({ready:true}), start:()=>assert.fail("sent under a different policy")});
  control({type:"__quota_check", attempt, proof:{}});
  await Promise.resolve();
  assert.equal(events.at(-1).type, "__quota_ready");
  approval = null;
  control({type:"__quota_commit", attempt, text, expires:Date.now()+10000});
  assert.equal(events.at(-1).type, "__quota_refused");
});

for (const engine of ["claude", "codex"]) {
  const options={ timeout:10000, skip:engine==="codex" && process.platform==="win32" };
  test(engine+" confirms renewal after restarting and sends one new message to the same session",options,async t=>{
    const {open,calls,update}=sandbox(t,engine);
    const first=open();
    first.send(input);
    const error=await first.until("error");
    assert.equal(error.interruption.kind,"plan_limit");
    await first.until("turn_done");
    const {proof}=await first.until("__quota_offer");
    assert.equal(proof.session,session);
    assert.equal(proof.window,"five_hour");
    assert.equal(JSON.stringify(proof).includes("demo@"),false);
    await first.close();
    const next=open();
    const probe={type:"__quota_check",attempt,proof};
    next.send({type:"__quota_restore",proof});
    next.send(probe);
    await next.until("__quota_blocked");
    update({account:"other@example.invalid",used:2,reset:reset+7200});
    next.send(probe);
    await next.until("__quota_refused");
    update({account:"demo@example.invalid",changed:true});
    next.send(probe);
    await next.until("__quota_refused");
    update({changed:false});
    next.send(probe);
    await next.until("__quota_ready");
    next.send({type:"__quota_cancel",attempt});
    const commit={type:"__quota_commit",attempt,text,expires:Date.now()+10000};
    next.send(commit);
    next.send(probe);
    await next.until("__quota_ready");
    assert.equal(calls().length,1);
    next.send(commit);
    next.send(commit);
    assert.equal((await next.until("__quota_started")).attempt,attempt);
    await next.until("turn_done");
    await next.close();
    assert.deepEqual(calls().map(c=>c.content),[input.text,text]);
    assert.equal(calls().at(-1).resume,session);
  });

  test(engine+" keeps one live session and confirms the new turn after the plan reopens",options,async t=>{
    const {open,calls,update}=sandbox(t,engine);
    const client=open(engine==="claude"?["--quota-read-home","meter-only"]:[]);
    client.send(input);
    const {proof}=await client.until("__quota_offer");
    update({used:1,reset:reset+7200});
    client.send({type:"__quota_check",attempt,proof});
    await client.until("__quota_ready");
    assert.equal(calls().length,1);
    client.send({type:"__quota_commit",attempt,text,expires:Date.now()+3000});
    assert.equal((await client.until("__quota_started")).attempt,attempt);
    await client.until("turn_done");
    await client.close();
    assert.deepEqual(calls().map(c=>c.content),[input.text,text]);
    assert.equal(calls().at(-1).resume,session);
  });

  for (const missing of [true,false]) {
    const status = missing ? "missing window" : "zero usage with no reset time";
    test(engine+" confirms a "+status+" only on two matching checks in the same wait",options,async t=>{
      const {open,calls,update}=sandbox(t,engine);
      const client=open();
      client.send(input);
      const {proof}=await client.until("__quota_offer");
      const check=async (expected,patch={},id=attempt)=>{
        update(patch);
        client.send({type:"__quota_check",attempt:id,proof});
        const event=await client.until(["__quota_ready","__quota_refused","__quota_blocked"]);
        assert.equal(event.type,"__quota_"+expected);
        assert.equal(event.attempt,id);
        assert.equal(calls().length,1);
      };
      await check("blocked",{missing,used:0,reset:null,weekly:21});
      await check("refused",{account:"other@example.invalid"});
      await check("blocked",{account:"demo@example.invalid"});
      await check("refused",{changed:true});
      await check("blocked",{changed:false});
      await check("refused",{closed:true});
      await check("blocked",{closed:false});
      await check("blocked",{missing:true,weekly:null});
      await check("blocked");
      await check("blocked",{missing,weekly:21});
      await check("blocked",{weeklyReset:reset+10800});
      await check("blocked",{},"other-wait");
      await check("blocked");
      client.send({type:"__quota_cancel",attempt});
      await check("blocked");
      await check("ready",{weekly:22,weeklyReset:reset+10801});
      const commit={type:"__quota_commit",attempt,text,expires:Date.now()+3000};
      client.send(commit);
      client.send(commit);
      await client.until("__quota_started");
      await client.until("turn_done");
      await client.close();
      assert.deepEqual(calls().map(c=>c.content),[input.text,text]);
      assert.equal(calls().at(-1).resume,session);
    });

    test(engine+" keeps a "+status+" pending until verified telemetry arrives",options,async t=>{
      const {open,calls,update}=sandbox(t,engine);
      const client=open();
      client.send(input);
      const {proof}=await client.until("__quota_offer");
      const probe={type:"__quota_check",attempt,proof};
      update({missing,used:0,reset:null,closed:true});
      client.send(probe);
      await client.until("__quota_refused");
      update({closed:false,changed:true});
      client.send(probe);
      await client.until("__quota_refused");
      update({changed:false,account:"other@example.invalid"});
      client.send(probe);
      await client.until("__quota_refused");
      update({account:"demo@example.invalid"});
      const before=Date.now();
      client.send(probe);
      const retry=await client.until("__quota_blocked");
      assert.ok(retry.reset>=before+60000);
      assert.equal(calls().length,1);
      update({missing:false,reset:reset+7200});
      client.send(probe);
      await client.until("__quota_ready");
      assert.equal(calls().length,1);
      client.send({type:"__quota_commit",attempt,text,expires:Date.now()+3000});
      await client.until("__quota_started");
      await client.until("turn_done");
      await client.close();
      assert.deepEqual(calls().map(c=>c.content),[input.text,text]);
      assert.equal(calls().at(-1).resume,session);
    });
  }

  test(engine+" restores a Run and binds one continuation to the remaining allowance",options,async t=>{
    const {open,calls,update}=sandbox(t,engine);
    const flags=engine==="claude" ? ["--parada","host","--teto-iteracoes","100","--teto-custo","10"] : [];
    const first=open(flags);
    first.send(input);
    const {proof}=await first.until("__quota_offer");
    await first.close();
    const client=open(flags);
    client.send({type:"__quota_restore",proof});
    update({used:0,reset:reset+7200,requestStop:true});
    const run={iteration:99,maxIterations:100,costUsd:7.5,maxCostUsd:10};
    const probe={type:"__quota_check",attempt,proof,run};
    for(const patch of [{iteration:100},{costUsd:10},{iteration:0},{maxCostUsd:11},{costUsd:-1}]) {
      client.send({...probe,run:{...run,...patch}});
      await client.until("__quota_refused");
    }
    if(engine==="claude"){
      assert.equal(proof.turnCost,0.12);
      client.send({...probe,run:{...run,costUsd:0}});
      await client.until("__quota_refused");
      client.send({...probe,run:undefined});
      await client.until("__quota_refused");
      client.send({...probe,run:{...run,maxCostUsd:9}});
      await client.until("__quota_refused");
    }
    client.send(probe);
    assert.deepEqual((await client.until("__quota_ready")).run,run);
    assert.equal(calls().length,1);
    const message={type:"__quota_commit",attempt,text,expires:Date.now()+3000};
    client.send(message);
    client.send(message);
    await client.until("__quota_started");
    if(engine==="claude"){
      const stop=await client.until("stop_request");
      assert.equal(stop.iteration,100);
      client.send({id:stop.id,decision:"continue"});
      assert.equal((await client.until("usage")).cost_session,0.21);
    }
    await client.until("turn_done");
    await client.close();
    assert.deepEqual(calls().map(c=>c.content),[input.text,text]);
    assert.equal(calls().at(-1).resume,session);
    if(engine==="claude") assert.equal(calls().at(-1).budget,2.62);
  });

  test(engine+" keeps a credit denial out of the renewal path", options, async t => {
    const {open, calls, update} = sandbox(t, engine);
    update({denial:"workspace_owner_credits_depleted", error:engine==="claude"?"billing_error":"usageLimitExceeded"});
    const client = open();
    client.send(input);
    const failure = await client.until("error");
    assert.equal(failure.interruption, undefined);
    await client.until("turn_done");
    client.send({type:"user", text:"Manual follow-up"});
    const next = await client.until(["__quota_offer", "error", "turn_done"]);
    assert.equal(next.type, "turn_done");
    await client.close();
    assert.deepEqual(calls().map(call => call.content), [input.text, "Manual follow-up"]);
  });

  test(engine+" declines a credential error without starting any new turn",options,async t=>{
    const {open,calls,update}=sandbox(t,engine);
    update({error:engine==="claude"?"authentication_failed":"unauthorized"});
    const client=open();
    client.send(input);
    assert.equal((await client.until("error")).interruption,undefined);
    await client.until("turn_done");
    await client.close();
    assert.equal(calls().length,1);
  });
}

for(const engine of ["claude","codex"]){
  for (const missing of [true, false]) {
    const state = missing ? "missing" : "zero without a date";
    test(engine+" accepts a moving weekly meter across a minute boundary when the target is "+state,()=>{
      const account={email:"user@example.invalid",apiProvider:"firstParty",organization:"demo",subscriptionType:"pro",type:"chatgpt",planType:"plus"};
      const now=Date.parse("2026-12-29T13:00:00Z");
      const proof={identity:accountKey(engine,account),marker:"original",window:"five_hour",reset:now,session};
      const observe=(weekly,stamp,absent=missing)=>{
        const reading=engine==="claude"
          ? claudeWindows(account,{subscription_type:"pro",rate_limits_available:true,rate_limits:{
            five_hour:absent?null:{utilization:0,resets_at:null},
            seven_day:{utilization:weekly,resets_at:stamp},
          }},proof.window)
          : codexWindows(account,{rateLimits:{planType:"plus",
            primary:absent?null:{windowDurationMins:300,usedPercent:0,resetsAt:null},
            secondary:{windowDurationMins:10080,usedPercent:weekly,resetsAt:Math.floor(Date.parse(stamp)/1000)}}},
          proof.window);
        return {identity:proof.identity,marker:proof.marker,reading};
      };
      const stamp="2026-12-29T16:59:59.802314Z";
      const first=renewal(proof,observe(21,stamp),now);
      assert.ok(first.sample);
      const due={...proof,reset:first.reset};
      const next=(weekly,at,absent)=>renewal(due,observe(weekly,at,absent),due.reset,first.sample);
      assert.deepEqual(next(22,"2026-12-29T17:00:00.113424Z"),{ready:true});
      assert.deepEqual(next(99,stamp),{ready:true});
      const outside=engine==="claude" ? 60_001 : 61_000;
      for (const delta of [-60_000,60_000,-outside,outside]) {
        const shifted=new Date(Date.parse(stamp)+delta).toISOString();
        assert.equal(!!next(21,shifted).ready,Math.abs(delta)===60_000);
      }
      assert.equal(next(100,stamp),null);
      assert.equal(next(21,stamp,!missing).reset,due.reset+60_000);
    });
  }

  test(engine+" waits for the next native due time and rejects stale siblings",()=>{
    const account={email:"user@example.invalid",apiProvider:"firstParty",organization:"demo",subscriptionType:"pro",type:"chatgpt",planType:"plus"};
    const proof={identity:accountKey(engine,account),marker:"original",window:"five_hour",reset:reset*1000,session};
    const now=proof.reset+1000;
    const read=(until,missing=true)=>engine==="claude"
      ? claudeWindows(account,{subscription_type:"pro",rate_limits_available:true,rate_limits:{
        five_hour:missing?null:{utilization:0,resets_at:null},
        seven_day:{utilization:20,resets_at:new Date(until).toISOString()},
      }},proof.window)
      : codexWindows(account,{rateLimits:{planType:"plus",
        primary:missing?null:{windowDurationMins:300,usedPercent:0,resetsAt:null},
        secondary:{windowDurationMins:10080,usedPercent:20,resetsAt:until/1000}}},
      proof.window);
    const observed={identity:proof.identity,marker:proof.marker,reading:read(now+120000)};
    const first=renewal(proof,observed,now);
    assert.equal(first.reset,now+60000);
    assert.ok(first.sample);
    const due={...proof,reset:first.reset};
    assert.equal(renewal(due,observed,first.reset-1,first.sample),null);
    assert.deepEqual(renewal(due,observed,first.reset,first.sample),{ready:true});
    const stale={...observed,reading:read(now-1000)};
    assert.deepEqual(renewal(due,stale,first.reset,first.sample),{reset:first.reset+60000});
    const zero={...observed,reading:read(now+120000,false)};
    assert.equal(renewal(due,zero,first.reset,first.sample).reset,first.reset+60000);
  });

  test(engine+" only rechecks empty readings after the promised time in the same session",()=>{
    const account={email:"user@example.invalid",apiProvider:"firstParty",organization:"demo",subscriptionType:"pro",type:"chatgpt",planType:"plus"};
    const proof={identity:accountKey(engine,account),marker:"original",window:"five_hour",reset:reset*1000};
    const now=Date.now();
    const read=(missing,closed)=>engine==="claude"
      ? claudeWindows(account,{subscription_type:"pro",rate_limits_available:true,rate_limits:{
        five_hour:missing?null:{utilization:0,resets_at:null},
        seven_day:closed?{utilization:100,resets_at:new Date(now+10000).toISOString()}:null
      }},proof.window)
      : codexWindows(account,{rateLimits:{planType:"plus",primary:missing?null:{windowDurationMins:300,usedPercent:0,resetsAt:null},
        secondary:closed?{windowDurationMins:10080,usedPercent:100,resetsAt:reset+3600}:null}},proof.window);
    for(const missing of [true,false]) {
      const observed={identity:proof.identity,marker:proof.marker,reading:read(missing,false)};
      const first=renewal(proof,observed,now);
      assert.equal(first.reset,now+60000);
      assert.equal(!!first.sample,!missing);
      assert.equal(!!renewal(proof,observed,now+60000,first.sample).ready,!missing);
      assert.equal(renewal(proof,observed,proof.reset-1),null);
      assert.equal(renewal(proof,{...observed,identity:"other"},now),null);
      assert.equal(renewal(proof,{...observed,marker:"changed"},now),null);
      assert.equal(renewal(proof,{...observed,reading:read(missing,true)},now),null);
    }
  });
}

test("Claude matches every sibling reset by name across reordered model windows",()=>{
  const account={email:"user@example.invalid",apiProvider:"firstParty",organization:"demo",subscriptionType:"pro"};
  const now=reset*1000;
  const proof={identity:accountKey("claude",account),marker:"original",window:"five_hour",reset:now,session};
  const model=(display_name,offset)=>({display_name,utilization:20,resets_at:new Date(now+offset).toISOString()});
  const observe=model_scoped=>({identity:proof.identity,marker:proof.marker,reading:claudeWindows(account,{
    subscription_type:"pro",rate_limits_available:true,rate_limits:{model_scoped},
  },proof.window)});
  const first=renewal(proof,observe([model("a",600_000),model("b",900_000)]),now);
  const next=windows=>renewal({...proof,reset:first.reset},observe(windows),first.reset,first.sample);
  assert.deepEqual(next([model("b",960_000),model("a",540_000)]),{ready:true});
  for (const changed of [
    [model("a",600_000)],
    [model("a",600_000),model("c",900_000)],
    [model("a",600_000),model("b",960_001)],
    [model("a",900_000),model("b",600_000)],
    [model("a",600_000),{display_name:"b",utilization:0,resets_at:null}],
  ]) assert.equal(next(changed).reset,first.reset+60_000);
});

for (const [label, plan] of [["Claude Max", "max"], ["Claude Pro", "pro"]]) {
  test(label + " identifies the same personal plan across accountInfo and usage", () => {
    const account = { email: "user@example.invalid", apiProvider: "firstParty", organization: "demo", subscriptionType: label };
    const identity = accountKey("claude", account);
    assert.ok(identity);
    assert.equal(identity, accountKey("claude", { ...account, subscriptionType: plan }));
    const usage = { subscription_type: plan, rate_limits_available: true, rate_limits: {
      five_hour: { utilization: 100, resets_at: new Date(reset * 1000).toISOString() },
    } };
    assert.equal(claudeWindows(account, usage).window, "five_hour");
    for (const other of [plan === "pro" ? "max" : "pro", label, null]) {
      assert.equal(claudeWindows(account, { ...usage, subscription_type: other }), null);
    }
  });
}

test("Claude requires an exact personal subscription label", () => {
  const account = { email: "user@example.invalid", apiProvider: "firstParty", organization: "demo" };
  for (const subscriptionType of ["Claude Team", "Claude Enterprise", "Claude Pro trial", "Max", "team", null]) {
    assert.equal(accountKey("claude", { ...account, subscriptionType }), null);
  }
});

for (const separate of [false, true]) {
  test("Claude keeps the journal intact on repeated checks with " +
    (separate ? "a separate usage home" : "the default usage home"), {timeout:10000}, async t => {
    const {open, calls, update} = sandbox(t, "claude");
    const client = open(separate ? ["--quota-read-home", "meter"] : []);
    client.send(input);
    const {proof} = await client.until("__quota_offer");
    update({touchOnResume:true, offline:true});
    const check = async () => {
      client.send({type:"__quota_check", attempt, proof});
      return (await client.until(["__quota_ready", "__quota_blocked", "__quota_refused"])).type;
    };
    assert.equal(await check(), "__quota_blocked");
    assert.equal(await check(), "__quota_blocked");
    update({offline:false, used:0, reset:null, weekly:25});
    assert.equal(await check(), "__quota_blocked");
    assert.equal(await check(), "__quota_ready");
    await client.close();
    assert.equal(calls().length, 1);
  });
}

test("Claude verifies the meter and the resumed account independently", {timeout:10000}, async t => {
  const {open, calls, update} = sandbox(t, "claude");
  const client = open(["--quota-read-home", "meter"]);
  client.send(input);
  const {proof} = await client.until("__quota_offer");
  update({used:1, reset:reset+7200});
  for (const field of ["meterAccount", "resumeAccount", "account"]) {
    update({[field]:"different@example.invalid"});
    client.send({type:"__quota_check", attempt, proof});
    const event = await client.until(["__quota_ready", "__quota_blocked", "__quota_refused"]);
    assert.equal(event.type, "__quota_refused", field);
    update({[field]:"demo@example.invalid"});
  }
  await client.close();
  assert.equal(calls().length, 1);
});

test("Claude rejects a session that changed while reading the meter", {timeout:10000}, async t => {
  const {open, calls, update} = sandbox(t, "claude");
  const client = open();
  client.send(input);
  const {proof} = await client.until("__quota_offer");
  update({changeDuringRead:true, used:1, reset:reset+7200});
  client.send({type:"__quota_check", attempt, proof});
  const event = await client.until(["__quota_ready", "__quota_blocked", "__quota_refused"]);
  assert.equal(event.type, "__quota_refused");
  await client.close();
  assert.equal(calls().length, 1);
});

test("Claude retries an offline meter and requires a fresh pair of readings after it returns", {timeout:10000}, async t => {
  const {open, calls, update} = sandbox(t, "claude");
  const client = open();
  client.send(input);
  const {proof} = await client.until("__quota_offer");
  update({used:0, reset:null, weekly:21});
  const probe = async () => {
    client.send({type:"__quota_check", attempt, proof});
    return client.until(["__quota_ready", "__quota_blocked", "__quota_refused"]);
  };
  assert.equal((await probe()).type, "__quota_blocked");
  // Agent SDK 0.3.358 reported rate_limits_available: true with a null
  // payload in the offline test using the published client.
  update({offline:true});
  for (let i = 0; i < 2; i++) {
    const before = Date.now();
    const event = await probe();
    assert.equal(event.type, "__quota_blocked");
    assert.ok(event.reset >= before + 60_000);
  }
  update({offline:false});
  assert.equal((await probe()).type, "__quota_blocked");
  assert.equal((await probe()).type, "__quota_ready");
  await client.close();
  assert.equal(calls().length, 1);
});

test("only a verified plan may retry an idle bucket, and a provider denial never authorizes a call",()=>{
  const claude={email:"user@example.invalid",apiProvider:"firstParty",organization:"demo",subscriptionType:"pro"};
  for (const available of [false, true, undefined]) {
    const idle={subscription_type:"pro",rate_limits_available:available,rate_limits:null};
    assert.deepEqual(claudeWindows(claude,idle,"five_hour"),{window:"five_hour",retry:true});
    assert.deepEqual(claudeWindows(claude,{...idle,rate_limits:undefined},"five_hour"),
      available === false ? {window:"five_hour",retry:true} : null);
    assert.equal(claudeWindows(claude,{...idle,subscription_type:null},"five_hour"),null);
    assert.equal(claudeWindows(claude,{...idle,subscription_type:"max"},"five_hour"),null);
    assert.equal(claudeWindows(claude,idle),null);
  }
  const codex={email:claude.email,type:"chatgpt",planType:"pro"};
  const weekly={windowDurationMins:10080,usedPercent:40,resetsAt:reset+7200};
  const usage={rateLimits:{planType:"pro",primary:weekly,secondary:null}};
  assert.deepEqual(codexWindows(codex,usage,"five_hour"),{window:"five_hour",retry:true,
    windows:[{window:"seven_day",used:40,reset:weekly.resetsAt*1000}]});
  assert.equal(codexWindows(codex,{...usage,ordinaryUsageAllowed:false},"seven_day"),null);
  assert.equal(codexWindows(codex,usage),null);
});

test("account, plan, overage, sibling windows and unknown readings fail closed",()=>{
  const c={email:"a@example.invalid",type:"chatgpt",planType:"plus"};
  assert.equal(accountKey("codex",{...c,planType:"business"}),null);
  assert.equal(accountKey("codex",{type:"apiKey"}),null);
  const primary={usedPercent:2,windowDurationMins:300,resetsAt:reset+3600};
  const secondary={usedPercent:100,windowDurationMins:10080,resetsAt:reset+7200};
  const read=patch=>codexWindows(c,{rateLimits:{planType:"plus",primary,...patch}},"five_hour");
  for(const patch of [{planType:"free"},{rateLimitReachedType:"workspace_owner_credits_depleted"},
    {credits:{hasCredits:true}},{primary:{...primary,usedPercent:null}}, {primary:{...primary,resetsAt:null}},
    {primary:{...primary,windowDurationMins:999}}])assert.equal(read(patch),null);
  assert.equal(read({secondary}),null);
  const claude={apiProvider:"firstParty",email:c.email,organization:"test",subscriptionType:"max"};
  assert.equal(accountKey("claude",{...claude,apiProvider:"gateway"}),null);
  assert.equal(claudeWindows(claude,{subscription_type:"max",rate_limits_available:true,rate_limits:{
    extra_usage:{is_enabled:true},five_hour:{utilization:10,resets_at:new Date().toISOString()}
  }},"five_hour"),null);
  const proof={identity:"one",marker:"stable",window:"five_hour",reset:reset*1000};
  const fresh={identity:"one",marker:"stable",reading:read({})};
  assert.equal(renewal(proof,fresh,proof.reset-1),null);
  assert.equal(renewal(proof,{...fresh,identity:"other"},Date.now()),null);
  assert.equal(renewal(proof,{...fresh,marker:"changed"},Date.now()),null);
  assert.deepEqual(renewal(proof,fresh,Date.now()),{ready:true});
});

test("cancellation during an in-flight check cannot be undone by its late response",async()=>{
  const events=[];
  let done;
  const control=continuation({enabled:true,emit:e=>events.push(e),idle:()=>true,approval:()=>"manual",
    prepare:()=>new Promise(resolve=>{done=resolve;}),start:()=>assert.fail("spent after cancel")});
  control({type:"__quota_check",attempt,proof:{}});
  control({type:"__quota_cancel",attempt});
  done({ready:true});
  await Promise.resolve();
  control({type:"__quota_commit",attempt,text,expires:Date.now()+100});
  assert.deepEqual(events,[]);
});

test("bridge operations keep the native method separate from the nested wait action",()=>{
  const shim=readFileSync(new URL("../src-tauri/src/code_bridge/shim.rs",import.meta.url),"utf8");
  assert.match(shim,/quotaRun: true/);
  assert.match(shim,/quotaApproval: true/);
  const post=shim.match(/function post\(action, data\) \{[\s\S]*?\n  \}/)[0];
  const methods=shim.split("\n").filter(line=>/^\s*(quotaCheck|resumeQuota|cancelQuota):/.test(line));
  const sent=[];
  const bridge=runInNewContext(post+"\n({"+methods.join("\n")+"})",{
    reqs:{},seq:0,documento:"demo",sendNative:s=>sent.push(JSON.parse(s)),
  });
  for (const [method, action] of [["quotaCheck","pending"],["quotaCheck","arm"],["resumeQuota","restore"],
    ["resumeQuota",undefined],["cancelQuota",undefined]]) {
    bridge[method]({action,session:"name",attempt,approval:"sandbox",selectedApproval:"manual"});
    const msg=sent.pop();
    assert.equal(msg.action,method);
    assert.equal(msg.quota.action,action);
    assert.equal(msg.quota.attempt,attempt);
    assert.equal(msg.quota.approval,"sandbox");
    assert.equal(msg.quota.selectedApproval,"manual");
  }
});

test("a model-specific Claude window keeps a still-blocked plan paused",()=>{
  const account={email:"x@example.invalid",apiProvider:"firstParty",organization:"demo",subscriptionType:"max"};
  const meter={subscription_type:"max",rate_limits_available:true,rate_limits:{
    model_scoped:[{display_name:"Opus",utilization:100,resets_at:new Date((reset+3600)*1000).toISOString()}],
  }};
  const reading=claudeWindows(account,meter,"seven_day_opus");
  assert.equal(reading.blockedUntil,(reset+3600)*1000);
});

test("a live runner can only start a new turn after a recent unexpired confirmation",async()=>{
  const events=[];
  let busy=false, started=0;
  const control=continuation({enabled:true,emit:e=>events.push(e),idle:()=>!busy,approval:()=>"manual",
    prepare:async()=>({ready:true}),start:()=>started++});
  const probe={type:"__quota_check",attempt,proof:{}};
  const commit={type:"__quota_commit",attempt,text,expires:Date.now()-1};
  control(probe);
  await Promise.resolve();
  control(commit);
  assert.equal(events.at(-1).type,"__quota_refused");
  control(probe);
  await Promise.resolve();
  busy=true;
  control({...commit,expires:Date.now()+1000});
  assert.equal(events.at(-1).type,"__quota_refused");
  control({...probe,attempt:"second"});
  assert.deepEqual(events.at(-1),{type:"__quota_refused",attempt:"second"});
  assert.equal(started,0);
});
