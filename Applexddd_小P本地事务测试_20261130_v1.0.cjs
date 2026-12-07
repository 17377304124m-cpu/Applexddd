const { test } = require('node:test');
const assert = require('node:assert/strict');
const planner = require('./Applexddd_小P本地事务_20261130_v1.0.js');

const today = '2026-11-30';

function setup(data = {}) {
  const state = { todos: [], events: [], birthdays: [], accounts: [], ...data };
  let pendingBirthday;
  return {
    state,
    turn(message) {
      const command = planner.parse(message, pendingBirthday);
      pendingBirthday = command?.pendingBirthday;
      return planner.respond(command, { ...state,
        addEvent(event) { state.events.push(event); return true; },
        addTodo(text) { state.todos.push({ text, done: false }); return true; },
        completeTodo(index) { state.todos[index].done = true; return true; },
        addBirthday(birthday) { state.birthdays.push(birthday); return true; },
        addAccount(account) { state.accounts.push(account); return true; }
      }, today);
    }
  };
}

test('明确的账号录入指令保留账号内空格和密码原始字符，不在结果里回显', () => {
  const { state, turn } = setup();
  const privateValue = ' Ａ b!?,；＝ ';
  const user = 'test user';
  const reply = turn(`帮我记一下测试站的账号是 ${user}，密码是「${privateValue}」`);
  assert.match(reply, /已添加账号/);
  assert.equal(reply.includes(user) || reply.includes(privateValue), false);
  assert.deepEqual(state.accounts, [{ site: '测试站', user, pass: privateValue }]);
  assert.match(turn('新增账号：名称：另一个测试站；账号：another；密码：fake value?!'), /已添加账号/);
  assert.equal(state.accounts[1].pass, 'fake value?!');
});

test('同名不同账号可以新增，同名同账号提示存在且不会覆盖', () => {
  const { state, turn } = setup({ accounts: [{ site: '测试站', user: 'existing', pass: 'original' }] });
  assert.match(turn('添加账号：名称：测试站；账号：existing；密码：replacement'), /已存在/);
  assert.equal(state.accounts[0].pass, 'original');
  assert.match(turn('添加账号：名称：测试站；账号：other；密码：synthetic'), /已添加账号/);
  assert.equal(state.accounts.length, 2);
});

test('账号资料不完整、非明确新增或超长均作为私密请求处理', () => {
  for (const text of [
    '帮我新增账号：名称：测试站，账号：synthetic',
    '密码是 synthetic',
    '先别添加账号，账号：synthetic，密码：synthetic',
    '如何添加账号，名称：测试站，账号：synthetic，密码：synthetic',
    `新增账号：名称：测试站；账号：synthetic；密码：${'x'.repeat(61)}`
  ]) {
    assert.equal(planner.parse(text)?.type, 'accountHelp');
  }
  assert.equal(planner.parse('bare follow up', undefined, true)?.type, 'accountHelp');
  assert.equal(planner.parse('取消录入账号', undefined, true)?.cancel, true);
  assert.equal(planner.parse('怎么重置密码？'), null);
  assert.equal(planner.parse('加个待办：改密码')?.type, 'addTodo');
});

test('账号截图只预填明确标注的字段，保留密码内空格和标点', () => {
  const result = planner.parseAccountImage('平台：本机示例\n用 户 名: demo user\n密 码：x ?&；: #\n未标注文本');
  assert.deepEqual(result, { site: '本机示例', user: 'demo user', pass: 'x ?&；: #' });
  assert.deepEqual(planner.parseAccountImage('Website: Sample  Username: demo  Password:'), {
    site: 'Sample', user: 'demo', pass: ''
  });
  assert.equal(planner.parseAccountImage('Password: sample;tag:xy').pass, 'sample;tag:xy');
});

test('截图重复冲突和不能确认的内容留空，图片账号指令永远走本机', () => {
  assert.deepEqual(planner.parseAccountImage('登录页面\n账号：one\n账号：two\n密码：****'), {
    site: '', user: '', pass: ''
  });
  for (const mask of ['••••••', '******', '＊ ＊ ＊']) {
    assert.equal(planner.parseAccountImage('账号：demo\n密码：' + mask).pass, '');
  }
  for (const command of ['识图存账号', '帮我把图里的账号存到账户本', '请识别这张截图里的账号和密码']) {
    assert.equal(planner.parse(command)?.type, 'accountImage');
  }
});

test('自然句写入次日日程并保留时间，重复发送不重复写入', () => {
  const { state, turn } = setup();
  assert.match(turn('明天下午三点去开会'), /已添加日程.*2026-12-01/);
  assert.match(state.events[0].note, /下午三点/);
  assert.match(turn('明天下午三点去开会'), /已记录/);
  assert.equal(state.events.length, 1);
  assert.match(turn('明天有什么日程？'), /去开会/);
});

test('支持待办查询与完成，重名拒绝猜测', () => {
  const unique = setup();
  assert.match(unique.turn('加个待办：交材料'), /已添加待办/);
  assert.match(unique.turn('把交材料标为完成'), /已标记完成/);
  assert.match(unique.turn('把交材料标为完成'), /已经完成/);
  assert.match(unique.turn('有哪些待办已经完成？'), /交材料/);
  const repeated = setup({ todos: [{ text: '交材料', done: false }, { text: '交材料', done: false }] });
  assert.match(repeated.turn('完成待办：交材料'), /同名/);
  assert.ok(repeated.state.todos.every(todo => !todo.done));
});

test('按农历登记好友生日，且指定好友查询显示公历日期', () => {
  const { state, turn } = setup();
  assert.match(turn('记一下小明的生日是农历十月廿三'), /已添加/);
  assert.equal(state.birthdays[0].month, 10);
  assert.equal(state.birthdays[0].day, 23);
  assert.match(turn('小明的生日是哪天？'), /2026-12-01/);
  assert.match(turn('小明生日是哪天？'), /2026-12-01/);
  assert.match(turn('最近谁过生日？'), /小明/);
});

test('常用语序、简称和初几日期可以直接登记好友生日', () => {
  const { state, turn } = setup();
  assert.match(turn('帮我添加好友生日，小明农历十月初三'), /已添加.*小明/);
  assert.match(turn('小红的生日是腊月廿三'), /已添加.*小红/);
  assert.match(turn('帮我把小林的生日记到日历，阴历闰六月初一'), /已添加.*小林/);
  assert.match(turn('我想记录小李农历八月十五的生日'), /已添加.*小李/);
  assert.deepEqual(state.birthdays.map(({ name, month, day, leap }) => [name, month, day, leap]), [
    ['小明', 10, 3, false], ['小红', 12, 23, false], ['小林', 6, 1, true], ['小李', 8, 15, false]
  ]);
});

test('生日缺日期或姓名时追问，只有收到明确补充才登记', () => {
  const { state, turn } = setup();
  assert.match(turn('帮我把小明的生日加到日历'), /小明.*日期/);
  assert.deepEqual(state.birthdays, []);
  assert.match(turn('农历八月十五'), /已添加.*小明/);
  assert.match(turn('添加好友生日，农历正月初五'), /姓名/);
  assert.equal(turn('谢谢'), null);
  assert.equal(state.birthdays.length, 1);
  assert.match(turn('添加好友生日，农历正月初五'), /姓名/);
  assert.match(turn('姓名是小红'), /已添加.*小红/);
  assert.match(turn('添加好友生日，农历八月十五'), /姓名/);
  assert.match(turn('算了'), /没有执行/);
  assert.equal(turn('姓名是小林'), null);
  assert.equal(state.birthdays.length, 2);
});

test('月份日期缺少历法时追问，公历只用明确且有效的出生日期换算', () => {
  const { state, turn } = setup();
  assert.match(turn('添加生日，小明8月15日'), /农历.*公历/);
  assert.match(turn('公历8月15日'), /出生年份/);
  assert.match(turn('公历2023年2月29日'), /有效的公历日期/);
  assert.deepEqual(state.birthdays, []);
  assert.match(turn('公历2000年2月5日'), /农历每年重复.*按农历换算/);
  assert.deepEqual(state.birthdays, []);
  assert.match(turn('按农历换算'), /已添加.*小明.*农历正月初一/);
  assert.deepEqual(state.birthdays[0], { name: '小明', month: 1, day: 1, leap: false, note: '' });
});

test('出生资料存在歧义或属于询问时不会写入生日', () => {
  const { state, turn } = setup();
  assert.doesNotMatch(turn('小明的生日是农历十月初三吗？') || '', /已添加/);
  assert.equal(turn('不要添加好友生日，小明农历十月初三'), '没有执行添加或修改。');
  assert.equal(turn('农历十月初三'), null);
  assert.equal(turn('我听说小明的生日是农历十月初三'), null);
  assert.match(turn('添加好友生日，小明农历十月卅一'), /有效的农历/);
  assert.deepEqual(state.birthdays, []);
});

test('缺日期、否定句和询问不会误写，闲聊留给模型', () => {
  const { state, turn } = setup();
  assert.match(turn('帮我添加日程：开会'), /有效日期/);
  assert.match(turn('不要添加待办：交材料'), /没有执行/);
  assert.equal(planner.parse('明天开会吗？'), null);
  assert.equal(planner.parse('帮我写首诗'), null);
  assert.deepEqual([state.events, state.todos], [[], []]);
});

test('礼貌请求可以登记明确事项，未确定的行程不落盘', () => {
  const { state, turn } = setup();
  assert.match(turn('可以帮我加个待办：交材料吗？'), /已添加待办/);
  assert.equal(state.todos[0].text, '交材料');
  assert.match(turn('添加日程：明天可能去开会'), /不确定/);
  assert.equal(state.events.length, 0);
  assert.match(turn('2月30日有什么日程？'), /有效的公历日期/);
});
