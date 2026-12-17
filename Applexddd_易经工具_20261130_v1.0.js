(function () {
  'use strict';

  const positions = ['大安', '留连', '速喜', '赤口', '小吉', '空亡'];
  const positionNotes = [
    '大安在掌诀中取安稳之象。旧课以行人尚未动身为例，侧重事态平稳、局面尚定。',
    '留连在掌诀中取迁延之象。旧课以行人迟迟未归为例，侧重等待和事情的进度。',
    '速喜在掌诀中取消息来得快之象。旧课以收到消息、与人相见为例，侧重音信和回应。',
    '赤口在掌诀中取口舌争执之象。旧课多用言语冲突举例，侧重沟通中的分歧。',
    '小吉在掌诀中取小有顺遂、往来和合之象。旧课以容易商量为例，侧重人与人之间的配合。',
    '空亡在掌诀中取落空、音信未明之象。旧课以消息稀少为例，侧重结果尚不明朗。'
  ];
  const branches = '子丑寅卯辰巳午未申酉戌亥'.split('');
  const castOptions = ['三字 · 老阴', '一背 · 少阳', '两背 · 少阴', '三背 · 老阳'];
  const lineNames = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];
  const trigrams = ['乾（天）', '兑（泽）', '离（火）', '震（雷）', '巽（风）', '坎（水）', '艮（山）', '坤（地）'];
  const trigramIndexByMask = [7, 3, 5, 1, 6, 2, 4, 0];
  const hexagramNames = [
    '乾', '坤', '屯', '蒙', '需', '讼', '师', '比',
    '小畜', '履', '泰', '否', '同人', '大有', '谦', '豫',
    '随', '蛊', '临', '观', '噬嗑', '贲', '剥', '复',
    '无妄', '大畜', '颐', '大过', '坎', '离', '咸', '恒',
    '遁', '大壮', '晋', '明夷', '家人', '睽', '蹇', '解',
    '损', '益', '夬', '姤', '萃', '升', '困', '井',
    '革', '鼎', '震', '艮', '渐', '归妹', '丰', '旅',
    '巽', '兑', '涣', '节', '中孚', '小过', '既济', '未济'
  ];
  const hexagramNotes = {
    乾: '以天的健行和龙的进退写主动有为。由潜藏到奋发，再到盛极，强调行动要合乎时机。',
    坤: '以大地承载万物、母马耐行写柔顺持久，强调厚实、包容与持续承接。',
    屯: '以万物初生、遭遇阻力写事业初起。卦义在克服初难，也重视建立支持和秩序。',
    蒙: '以启发蒙昧写学习的起点，强调求教、循序引导与养成。',
    需: '以云在天上、雨尚未落写对时机的等待。卦义着眼于在条件未齐时保持笃定。',
    讼: '以天与水运行方向相背写争执。卦义重在看清争端的起因和止争的时机。',
    师: '以统领众人、调动队伍写组织之道，重点是纪律、正当目的和带领者的能力。',
    比: '以地上有水、众流相亲写依附和结盟。卦义着眼于归附的依据和彼此的信任。',
    小畜: '以云聚未雨写力量慢慢蓄积。进展暂受约束，卦义着眼于渐积与整备。',
    履: '以踩在虎尾附近写处境的敏感和分寸，重点是依礼谨行并辨明位置。',
    泰: '以天地之气相交写上下通达。卦义重在交流、互通和小大消长之间的平衡。',
    否: '以天地之气不交写阻隔。卦义着眼于上下疏离、意见难通时如何守住立场。',
    同人: '以在开阔之处与人相会写聚合。卦义强调用可共享的目标连接不同的人。',
    大有: '以日光照临广阔大地写丰盛。卦义既讲拥有资源，也讲怎样使资源得其所。',
    谦: '以山藏在地下写有实而自处谦下，强调降低姿态、调平高下。',
    豫: '以雷出地而万物振动写欣悦与动员，重点是顺势组织行动。',
    随: '以相随、适应时势写选择跟随，着眼于怎样在关系中保持自己的准则。',
    蛊: '以久积的败坏写整顿积弊。卦义着眼于查明事情的来由，并顾及治理后的延续。',
    临: '以泽边之地写临近与照临，强调主动接近、察看和照料。',
    观: '以风行地上写观察和示范。卦义包括观看处境，也包括自身被众人观看。',
    噬嗑: '以咬合时遇到阻隔写辨明并处理障碍，也引出规则和裁断的主题。',
    贲: '以山下有火写文饰和表达。卦义关注表面形式怎样与内在质地相称。',
    剥: '以山附于地写逐层剥落。卦义着眼于基础受损、原有支撑渐薄的过程。',
    复: '以雷在地中、阳气复归写止后再起。重点是回到起点、修正偏离和渐见生机。',
    无妄: '以少私妄、合常理为主题，也讨论无意招致的变故，着眼于动机和行事依据。',
    大畜: '以山中有天写蓄养与收束。卦义强调积累才能、资源和足以承当大事的能力。',
    颐: '以口颊进食写滋养。卦义兼看自身取用、给别人的供养，也延伸到言语饮食的节制。',
    大过: '以梁木受重而弯曲写负担过重。卦义强调辨明承载力与局面失衡的程度。',
    坎: '以水连续流入险坎写重重险阻。卦义关注身处反复困难时的守信与持久。',
    离: '以两重火光写明察和依附。卦义既看事理能否照明，也看光亮所凭借的条件。',
    咸: '以感应和相互牵动写人与人之间的影响。卦义着眼于能否以开放的态度接纳回应。',
    恒: '以雷与风的配合写持续。卦义关注长期坚持的常道，以及怎样随时变化而维持方向。',
    遁: '以退避写与时偕行。卦义重在辨明该后退的时机，以及退出时保有的选择。',
    大壮: '以雷在天上写力量壮盛。卦义着眼于力量的约束、分寸和正当使用。',
    晋: '以晨光升出大地写推进与显明，重点是逐渐获得照见、认可或发展空间。',
    明夷: '以光沉入地中写光明受掩。卦义重在环境不利时，藏护明察和自身的立场。',
    家人: '以风自火出写由内及外的家中秩序，重点是日常言行、责任和彼此的角色。',
    睽: '以火上行、水泽下润写志向分歧。卦义着眼于理解差异并寻找仍能相通的地方。',
    蹇: '以山上有险水写前路艰难。卦义强调察觉阻碍，在停步、转向与借力之间衡量。',
    解: '以雷雨起而郁结舒展写困局解除。卦义关注障碍松动后如何及时料理后续。',
    损: '以减少和让渡写取舍。卦义关注节制是否合时，以及减少一处怎样使另一处得到支持。',
    益: '以增益和补助写资源的流向，重点在帮助确有需要之处，以及增益能否落实。',
    夬: '以决断和公开说清写处理已经积累的矛盾。卦义也强调行动前辨明危险和分寸。',
    姤: '以风行天下写猝然相遇。卦义着眼于辨认新出现的力量与接触后的边界。',
    萃: '以水聚地上写人群、资源的汇集。卦义关注聚合的中心和维持聚合的准备。',
    升: '以树木从地中逐寸生长写上升，重点是从细小处积累并循序向上。',
    困: '以泽中缺水写资源受限、处境窘困。卦义关注受困时守住志向并辨别空言。',
    井: '以群居共汲一口井写共同资源和长久供给，关注资源是否得到养护并让人取用。',
    革: '以水火相息写旧有形式的变更。卦义强调改革要合时、有依据并获得信任。',
    鼎: '以鼎烹食、化生为熟写把原料转成可用之物，也以器具的安排象征人才和制度。',
    震: '以雷声骤起写惊动。卦义关注在突发变化中先有所警觉，再恢复从容。',
    艮: '以两山相叠写止息，强调辨明应该安止的时机、位置和边界。',
    渐: '以山上之木慢慢生长写循序发展。卦义着眼于每一步的积累与稳定。',
    归妹: '借古代婚嫁写关系中的次序与位置，着眼于角色未妥时贸然推进所带来的张力。',
    丰: '以雷电俱至写盛大与显明。卦义着眼于高峰期有较多事务，也须看到盛衰的转折。',
    旅: '以火在山上写行旅和暂居。卦义关注离开熟悉环境后如何自处、守礼与适应。',
    巽: '以风柔和而反复吹行写谦顺和渐入。卦义重在靠细微、持续的影响推动事情。',
    兑: '以两泽相连写欣悦与交流。卦义察看愉悦怎样来自相互讲习和真诚回应。',
    涣: '以风吹水面写聚结松散。卦义既看隔阂如何消解，也看分散后怎样重新建立联系。',
    节: '以泽上有水写容量和尺度。卦义关注为资源与行为定下合宜的限度。',
    中孚: '以诚意与内在信实为主题，关注人与人之间的信任如何形成并传达到外部。',
    小过: '以飞鸟的高低写小事可稍有过越。卦义强调控制行动的规模并留意分寸。',
    既济: '以水火各得其位写事情已成。卦义进一步关注成事之后如何提防秩序松动。',
    未济: '以尚未渡过水面写事情接近完成而未竟。卦义强调留意最后一步的条件和次序。'
  };
  const classicTitles = {
    讼: '訟', 师: '師', 谦: '謙', 随: '隨', 蛊: '蠱', 临: '臨', 观: '觀',
    贲: '賁', 剥: '剝', 复: '復', 颐: '頤', 大过: '大過', 离: '離', 遁: '遯',
    大壮: '大壯', 晋: '晉', 损: '損', 渐: '漸', 归妹: '歸妹', 丰: '豐',
    兑: '兌', 涣: '渙', 节: '節', 小过: '小過', 既济: '既濟', 未济: '未濟'
  };
  // 行为下卦，列为上卦。二者均按乾、兑、离、震、巽、坎、艮、坤排列。
  const hexagramNumbers = [
    [1, 43, 14, 34, 9, 5, 26, 11],
    [10, 58, 38, 54, 61, 60, 41, 19],
    [13, 49, 30, 55, 37, 63, 22, 36],
    [25, 17, 21, 51, 42, 3, 27, 24],
    [44, 28, 50, 32, 57, 48, 18, 46],
    [6, 47, 64, 40, 59, 29, 4, 7],
    [33, 31, 56, 62, 53, 39, 52, 15],
    [12, 45, 35, 16, 20, 8, 23, 2]
  ];

  function calculateLiuRen(month, day, shichen) {
    if (![month, day, shichen].every(Number.isInteger) ||
        month < 1 || month > 12 || day < 1 || day > 30 || shichen < 1 || shichen > 12) return null;
    const monthPosition = (month - 1) % 6;
    const dayPosition = (monthPosition + day - 1) % 6;
    const hourPosition = (dayPosition + shichen - 1) % 6;
    return [positions[monthPosition], positions[dayPosition], positions[hourPosition]];
  }

  function explainLiuRen(month, day, shichen) {
    const result = calculateLiuRen(month, day, shichen);
    if (!result) return null;
    const [monthPosition, dayPosition, hourPosition] = result;
    return {
      steps: [
        { label: '月位', from: positions[0], anchor: '正月', count: month, position: monthPosition },
        { label: '日位', from: monthPosition, anchor: '初一', count: day, position: dayPosition },
        { label: '时位', from: dayPosition, anchor: '子时', count: shichen, position: hourPosition }
      ],
      reading: positionNotes[positions.indexOf(hourPosition)]
    };
  }

  function getShichen(hour) {
    return Math.floor((hour + 1) / 2) % 12 + 1;
  }

  function getBeijingLiuRenInputs(now, calendar) {
    const beijing = new Date(now.getTime() + 8 * 60 * 60 * 1000);
    const { lunarMonth, lunarDay } = calendar.getDayInfo(beijing.getUTCFullYear(), beijing.getUTCMonth() + 1, beijing.getUTCDate());
    return { month: lunarMonth, day: lunarDay, shichen: getShichen(beijing.getUTCHours()) };
  }

  function identifyHexagram(lines) {
    const lowerMask = Number(lines[0]) + 2 * Number(lines[1]) + 4 * Number(lines[2]);
    const upperMask = Number(lines[3]) + 2 * Number(lines[4]) + 4 * Number(lines[5]);
    const lowerIndex = trigramIndexByMask[lowerMask];
    const upperIndex = trigramIndexByMask[upperMask];
    const number = hexagramNumbers[lowerIndex][upperIndex];
    return { number, name: hexagramNames[number - 1], upper: trigrams[upperIndex], lower: trigrams[lowerIndex], lines };
  }

  function readHexagrams(backs) {
    if (backs.length !== 6 || Array.from(backs).some(count => !Number.isInteger(count) || count < 0 || count > 3)) return null;
    const values = backs.map(count => count + 6);
    const lines = values.map(value => value % 2 === 1);
    const changing = values.map(value => value === 6 || value === 9);
    const moving = lineNames.map((_, index) => index + 1).filter(position => changing[position - 1]);
    const main = identifyHexagram(lines);
    const changed = moving.length ? identifyHexagram(lines.map((yang, index) => changing[index] ? !yang : yang)) : null;
    return { main, changed, moving };
  }

  function explainHexagrams({ main, changed, moving }) {
    const sections = [{ name: '下卦', key: 'lower' }, { name: '上卦', key: 'upper' }];
    const [mainReading, changedReading] = [main, changed].map(hexagram => hexagram && ({
      summary: hexagramNotes[hexagram.name],
      source: 'https://zh.wikisource.org/zh-hans/周易/' + encodeURIComponent(classicTitles[hexagram.name] || hexagram.name)
    }));
    const trigramChanges = changed ? sections.filter(section => main[section.key] !== changed[section.key])
      .map(section => `${section.name}由${main[section.key]}变为${changed[section.key]}`) : [];
    return {
      main: mainReading, changed: changedReading, trigramChanges,
      moving: moving.map(position => {
        const yang = main.lines[position - 1];
        const sign = yang ? '九' : '六';
        const label = position === 1 ? `初${sign}` : position === 6 ? `上${sign}` : sign + lineNames[position - 1][0];
        return { label, change: yang ? '老阳变阴' : '老阴变阳', trigram: sections[position <= 3 ? 0 : 1].name };
      })
    };
  }

  function renderTool(host, calendar) {
    const lunarOptions = values => values.map((label, index) => `<option value="${index + 1}">${label}</option>`).join('');
    const coinOptions = castOptions.map((label, index) => `<option value="${index}">${label}</option>`).join('');
    host.innerHTML = `
      <div class="segmented" role="group" aria-label="易经工具功能">
        <button class="segment active" type="button" aria-controls="yijing-liuren" aria-pressed="true">小六壬</button>
        <button class="segment" type="button" aria-controls="yijing-hexagrams" aria-pressed="false">六爻</button>
      </div>
      <section id="yijing-liuren" class="backup-card yijing-card" aria-labelledby="yijing-liuren-title">
        <h2 class="section-title" id="yijing-liuren-title">小六壬排课</h2>
        <p class="yijing-intro">小六壬是按农历月、日和时辰顺数六个课位的民俗掌诀。可按自己的日期填写，也可填入当前北京时间。</p>
        <form class="yijing-form">
          <div class="yijing-lunar-fields">
            <label class="entry-field"><select name="month">${lunarOptions(calendar.lunarMonthNames)}</select><span>农历月</span></label>
            <label class="entry-field"><select name="day">${lunarOptions(calendar.lunarDayNames)}</select><span>农历日</span></label>
            <label class="entry-field"><select name="shichen">${lunarOptions(branches.map(branch => branch + '时'))}</select><span>时辰</span></label>
          </div>
          <div class="yijing-actions">
            <button type="submit" class="btn primary">起课</button>
            <button type="button" data-yijing-now class="btn">填入当前时间</button>
          </div>
        </form>
        <div class="yijing-result" role="status"></div>
        <details class="yijing-guide">
          <summary>掌诀与计时说明</summary>
          <p>六位顺序为大安、留连、速喜、赤口、小吉、空亡。大安算正月，月落位算初一，日落位算子时，逐步顺数。</p>
          <p>子时为 23:00 至次日 01:00，农历日期在北京时间 00:00 换日。闰月沿用同名月份的数值。</p>
          <p><a href="https://x.8s8s.com/shengxiao/23/15179.html" target="_blank" rel="noopener noreferrer">《玉匣记》六壬时课</a></p>
        </details>
      </section>
      <section id="yijing-hexagrams" class="backup-card yijing-card" aria-labelledby="yijing-hexagram-title" hidden>
        <h2 class="section-title" id="yijing-hexagram-title">六爻排卦</h2>
        <p class="yijing-intro">每次掷三枚钱币记一爻，六次从下往上组成一卦。用相同一面记作「背」，另一面记作「字」。</p>
        <form class="yijing-form">
          <div class="yijing-coin-fields">
            ${lineNames.map((label, index) => `<label class="entry-field"><select name="cast-${index + 1}" required><option value="">选择掷币结果</option>${coinOptions}</select><span>${index + 1}. ${label}</span></label>`).join('')}
          </div>
          <div class="yijing-actions">
            <button type="submit" class="btn primary">生成卦象</button>
            <button type="button" data-yijing-random class="btn">模拟掷币</button>
          </div>
        </form>
        <div class="yijing-result" role="status"></div>
        <details class="yijing-guide">
          <summary>读卦方法</summary>
          <p>实线是阳爻，断线是阴爻。六爻分为下三爻的下卦与上三爻的上卦。老阴、老阳为动爻，把这些爻的阴阳翻转后得到变卦。</p>
          <p><a href="https://www.shidianguji.com/book/XYXZSBY/chapter/1laba3s8ovar2" target="_blank" rel="noopener noreferrer">《增删卜易》占卦法</a> · <a href="https://zh.wikisource.org/zh-hans/周易#六十四卦速查表" target="_blank" rel="noopener noreferrer">《周易》六十四卦</a></p>
        </details>
      </section>
      <p class="yijing-cultural-note">推算结果仅供传统文化学习和演示。</p>`;

    const methodButtons = host.querySelectorAll('[aria-controls]');
    methodButtons.forEach(button => button.addEventListener('click', () => {
      methodButtons.forEach(item => {
        const selected = item === button;
        item.classList.toggle('active', selected);
        item.setAttribute('aria-pressed', String(selected));
        host.querySelector('#' + item.getAttribute('aria-controls')).hidden = !selected;
      });
    }));

    const liuRenForm = host.querySelector('#yijing-liuren form');
    const liuRenResult = host.querySelector('#yijing-liuren .yijing-result');
    const fillCurrentTime = () => {
      const inputs = getBeijingLiuRenInputs(new Date(), calendar);
      Object.entries(inputs).forEach(([key, value]) => { liuRenForm.elements[key].value = String(value); });
      liuRenResult.replaceChildren();
    };
    fillCurrentTime();
    host.querySelector('[data-yijing-now]').addEventListener('click', fillCurrentTime);
    liuRenForm.addEventListener('change', () => liuRenResult.replaceChildren());
    liuRenForm.addEventListener('submit', event => {
      event.preventDefault();
      const { month, day, shichen } = liuRenForm.elements;
      const { steps, reading } = explainLiuRen(+month.value, +day.value, +shichen.value);
      liuRenResult.innerHTML = `
        <h3>起课结果 · ${steps[2].position}</h3>
        <dl class="yijing-reading">
          ${steps.map(({ label, position, from, anchor, count }) => `
            <div><dt>${label} · ${position}</dt><dd>从${from}起${anchor}，含起点顺数 ${count} 位。</dd></div>`).join('')}
          <div><dt>时位解析</dt><dd>${reading}</dd></div>
        </dl>`;
    });

    const hexagramForm = host.querySelector('#yijing-hexagrams form');
    const hexagramResult = host.querySelector('#yijing-hexagrams .yijing-result');
    const casts = Array.from(hexagramForm.querySelectorAll('select'));
    hexagramForm.addEventListener('change', () => hexagramResult.replaceChildren());
    hexagramForm.addEventListener('submit', event => {
      event.preventDefault();
      const { main, changed, moving } = readHexagrams(casts.map(select => Number(select.value)));
      const analysis = explainHexagrams({ main, changed, moving });
      const describe = (heading, hexagram) => `
        <figure class="yijing-hexagram">
          <figcaption><span>${heading}</span><strong>${hexagram.name} · 第 ${hexagram.number} 卦</strong></figcaption>
          <ul aria-label="卦画，由上爻至初爻">
            ${hexagram.lines.map((yang, index) => {
              const isMoving = moving.includes(index + 1);
              return `<li class="yijing-line"><span>${lineNames[index]}</span>
                <span class="yijing-line-mark${yang ? ' yijing-line-yang' : ''}" role="img" aria-label="${yang ? '阳爻' : '阴爻'}"></span>
                <span class="yijing-line-move">${isMoving ? (heading === '本卦' ? '动' : '变') : ''}</span></li>`;
            }).reverse().join('')}
          </ul>
          <p>上卦 ${hexagram.upper}<br>下卦 ${hexagram.lower}</p>
        </figure>`;
      hexagramResult.innerHTML = `
        <h3>卦象</h3>
        <p>${moving.length ? '动爻为' + moving.map(position => lineNames[position - 1]).join('、') : '六爻均静，无变卦。'}</p>
        <div class="yijing-hexagram-grid">${describe('本卦', main)}${changed ? describe('变卦', changed) : ''}</div>
        <h4 class="yijing-analysis-title">卦象解析</h4>
        <dl class="yijing-reading">
          <div><dt>本卦 · ${main.name}</dt><dd>${analysis.main.summary}
            <a href="${analysis.main.source}" target="_blank" rel="noopener noreferrer">查看本卦卦辞与爻辞</a></dd>
          </div>
          ${changed ? `
            <div><dt>动爻与变法</dt><dd>
              <ul>${analysis.moving.map(({ label, change, trigram }) => `<li>${label} · ${change}（${trigram}）</li>`).join('')}</ul>
              <p>爻名按本卦标注，可对照本卦原文查阅各爻的爻辞。</p>
            </dd></div>
            <div><dt>变卦 · ${changed.name}</dt><dd>${analysis.changed.summary}
              <p>翻转上述动爻后，${analysis.trigramChanges.join('，')}，与本卦形成对照。</p>
              <a href="${analysis.changed.source}" target="_blank" rel="noopener noreferrer">查看变卦原文</a></dd>
            </div>` : ''}
        </dl>`;
    });
    host.querySelector('[data-yijing-random]').addEventListener('click', () => {
      const tosses = crypto.getRandomValues(new Uint8Array(casts.length * 3));
      casts.forEach((select, index) => {
        const offset = index * 3;
        select.value = String((tosses[offset] & 1) + (tosses[offset + 1] & 1) + (tosses[offset + 2] & 1));
      });
      hexagramForm.requestSubmit();
    });
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { calculateLiuRen, getBeijingLiuRenInputs, getShichen, readHexagrams, explainLiuRen, explainHexagrams };
  } else {
    const host = document.getElementById('tool-yijing');
    if (host) renderTool(host, window.LifeCalendar);
  }
})();
