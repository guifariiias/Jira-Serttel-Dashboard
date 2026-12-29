'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const load = name => fs.readFileSync('public/assets/scripts/' + name + '.js', 'utf8');

test('o pacote não contém dados de chamados', () => {
  assert.equal(fs.existsSync('public/assets/scripts/data/MonthsData.js'), false);
  assert.doesNotMatch(load('app'), /initDefaultMonths/);
});

test('o login rápido permanece desativado mesmo com o flag antigo', () => {
  const handler = require('../api/auth/email-login');
  const res = { setHeader() {}, end(body) { this.body = JSON.parse(body); } };
  handler({method:'POST'}, res, {env:{EMAIL_ONLY_LOGIN:'true'}});
  assert.equal(res.statusCode, 410);
  assert.equal(res.body.token_hash, undefined);
});

test('preferências de setor não gravam chamados', () => {
  const prefs = {};
  const context = vm.createContext({allIssues:[{}], isMergedView:false, config:{mes:'Maio',ano:'2026'},
    MONTH_ORDER:['Maio'], buildMonthKey:()=> 'Maio_2026', activeSectors:new Map([['TI',true]]),
    getPrefs:()=> prefs, savePrefs:()=>{}, saveMonth:()=>assert.fail('gravação de chamados')});
  vm.runInContext(load('Months')+'\nsaveCurrentMonthState()',context);
  assert.equal(prefs.sectorsByMonth.Maio_2026[0], 'TI');
});

test('consulta não concede escrita e a permissão fica vinculada à conta', () => {
  const context = vm.createContext({currentAuthUser:{id:'a'}});
  vm.runInContext(load('MonthSync'),context);
  assert.equal(vm.runInContext("monthActor='a';dashboardRole='viewer';canEditMonths()",context),false);
  assert.equal(vm.runInContext("dashboardRole='editor';canEditMonths()",context),true);
  assert.equal(vm.runInContext("currentAuthUser.id='b';canEditMonths()",context),false);
});
