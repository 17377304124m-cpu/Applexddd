(function (root) {
  'use strict';

  function poem(title, subtitle, excerpt, description, originalPage = title) {
    return {
      title, subtitle, excerpt, description,
      url: `https://zh.wikisource.org/zh-hans/${encodeURIComponent(originalPage)}`,
      source: '维基文库原文'
    };
  }

  function place(title, subtitle, description, heritageId) {
    return {
      title, subtitle, description,
      url: `https://whc.unesco.org/en/list/${heritageId}/`,
      source: '联合国教科文组织世界遗产'
    };
  }

  function song(title, subtitle, description, url) {
    return { title, subtitle, description, url, source: 'Apple Music' };
  }

  const poems = [
    poem('江雪', '唐 · 柳宗元', '孤舟蓑笠翁，独钓寒江雪。',
      '前两句写飞鸟和行人都不见了，后两句才出现一叶小舟。读到「独」字，满篇的寂静有了落点。'),
    poem('山居秋暝', '唐 · 王维', '明月松间照，清泉石上流。',
      '松林里的月光和石上的泉声合在一起，写出雨后山间的清凉。后面竹林和荷叶的动静，又带出山居生活。'),
    poem('春夜喜雨', '唐 · 杜甫', '随风潜入夜，润物细无声。',
      '这场雨来得轻，诗人的欢喜也藏得深。结尾想象天亮后成都城里的花沾满雨水，才写出这夜雨的好处。'),
    poem('登鹳雀楼', '唐 · 王之涣', '欲穷千里目，更上一层楼。',
      '前两句写夕阳和黄河，后两句写观景的人还想看得更远，索性再登一层。道理从登楼的动作里自然生出。', '登鸛雀樓'),
    poem('静夜思', '唐 · 李白', '举头望明月，低头思故乡。',
      '举头和低头是两个很小的动作。诗人先把目光投向月亮，才在低头时写出他真正惦记的地方。', '靜夜思'),
    poem('枫桥夜泊', '唐 · 张继', '姑苏城外寒山寺，夜半钟声到客船。',
      '江边夜景从月落写到渔火，最后只留下传到船上的钟声。对夜泊的人来说，远处这点声音格外清楚。', '楓橋夜泊'),
    poem('夜雨寄北', '唐 · 李商隐', '何当共剪西窗烛，却话巴山夜雨时。',
      '诗人此刻在巴山听雨，却想到了重逢之后的一个晚上。未来想说的话，恰好是眼前这场雨。'),
    poem('题西林壁', '宋 · 苏轼', '不识庐山真面目，只缘身在此山中。',
      '换一个站处就看到另一种山形。前两句的观察，到最后变成一个问题，人身在其中还能看见多少全貌？', '題西林壁'),
    poem('九月九日忆山东兄弟', '唐 · 王维', '遥知兄弟登高处，遍插茱萸少一人。',
      '重阳想家时，诗人转而想象家人正在登高，还会发现身边少了自己。换到家人的眼光来写，思念有了另一层。', '九月九日憶山東兄弟'),
    poem('滁州西涧', '唐 · 韦应物', '春潮带雨晚来急，野渡无人舟自横。',
      '水势突然变急，渡口却空无一人，只有船横在水上。急雨与空船并在一处，使画面的动静格外分明。', '滁州西澗'),
    poem('游子吟', '唐 · 孟郊', '临行密密缝，意恐迟迟归。',
      '针脚缝得格外密，是因为母亲担心孩子出门久不回来。「密密」对着「迟迟」，让看得见的动作写出了心事。', '遊子吟_(孟郊)'),
    poem('望庐山瀑布', '唐 · 李白', '飞流直下三千尺，疑是银河落九天。',
      '远望时瀑布像挂在山前，细看却是水势直冲而下。最后把飞瀑想象成从天际落下的银河，写出仰望时的惊叹。', '望廬山瀑布'),
    poem('饮湖上初晴后雨二首·其二', '宋 · 苏轼', '水光潋滟晴方好，山色空蒙雨亦奇。',
      '晴时最显眼的是湖上的水光，雨时则是若隐若现的远山。两句并读，能看见天气怎样改变观景的重点。', '飲湖上初晴後雨二首')
  ];

  const places = [
    place('桂林漓江', '广西 · 峰林与河流',
      '漓江段属于中国南方喀斯特世界遗产。沿江既能看到一座座单独拔起的石峰，也能看到许多峰挨在一起的峰丛。', 1248),
    place('杭州西湖', '浙江 · 湖山与堤桥',
      '西湖的堤、岛、桥和塔，把湖水与周围的山连在一起。苏堤与白堤划开水面，也提供了从不同角度看山的路线。', 1334),
    place('苏州古典园林', '江苏 · 叠石、理水与借景',
      '拙政园以水面铺开空间，留园则以庭院和廊道串起不同景致。留意转过廊角时，视线如何被门洞和窗框重新组织。', 813),
    place('福建土楼', '福建 · 山间聚族民居',
      '土楼群里有圆楼也有方楼。夯土外墙厚实，内部各户朝向共同的院子，多层木构廊道把住宅连在一起。', 1113),
    place('厦门鼓浪屿', '福建 · 岛屿街巷与近代建筑',
      '鼓浪屿的近代街巷保留着不同来历的建筑。住宅、学校和宗教建筑沿坡道分布，能看到传统闽南做法与外来建筑式样怎样结合。', 1541),
    place('泉州古港', '福建 · 宋元时期的海上贸易',
      '宋元泉州的港口、桥梁、窑址和宗教建筑共同见证了远洋贸易。走到洛阳桥，可以从一座跨海湾的桥理解古港与内陆的联系。', 1561),
    place('丽江古城', '云南 · 水网与街巷',
      '水从古城附近的泉池引来，沿着支渠流进不同街巷。城里的石桥、街道和院落顺着地势展开，形成了丽江古城的格局。', 811),
    place('平遥古城', '山西 · 城墙、街市与传统商贸',
      '城墙内保留着传统街区、院落和店铺。清代在这里发展起来的票号，让商人能在外地兑取银两，是认识晋商经营的一条线索。', 812),
    place('红河哈尼梯田', '云南 · 山地农作景观',
      '林地涵养的水穿过山腰的村寨，再经沟渠流入层层稻田。梯田的形状常随坡度而变，山上的森林和山下的农田是一套相连的用水系统。', 1111),
    place('开平碉楼与村落', '广东 · 侨乡防御民居',
      '碉楼用厚墙和小窗抵御侵扰，楼顶和立面又常见外来建筑装饰。这些住与防兼用的高楼，记录了近代华侨回乡兴建家园的经历。', 1112),
    place('澳门历史城区', '澳门 · 港口街区',
      '妈阁庙反映了本地的海上生活，大三巴则是旧圣保禄教堂的遗存。几条街之间就能看到各自的建筑和社区沿着港口城市生长。', 1110),
    place('武夷山', '福建 · 九曲溪和书院遗存',
      '九曲溪在红色砂岩崖壁之间转折，两岸还分布着书院和寺观遗址。这里的山水与宋以后理学活动留下的历史联系紧密。', 911),
    place('洛阳龙门石窟', '河南 · 伊河两岸的石窟造像',
      '龙门石窟沿伊河两岸的崖壁展开。北魏洞窟和唐代奉先寺的大型造像各有风格，能帮助辨认不同年代的雕刻变化。', 1003),
    place('重庆大足石刻', '重庆 · 山崖上的宗教与日常',
      '北山、宝顶山等处的造像刻在山崖上。宝顶山的成组浮雕把宗教故事和生活细节放在同一片崖壁上，值得近看人物姿态。', 912)
  ];

  const songs = [
    song('平凡之路', '朴树 · 国语流行',
      '这首歌从平静的自述逐步走向开阔的合唱感，主题从远行回到普通生活。可以留意节奏怎样一点点向前推。', 'https://music.apple.com/cn/song/1438422297'),
    song('春江花月夜', '中国广播民族乐团 · 民乐合奏',
      '乐曲一段一段把旋律铺开，句尾常给下一段留下空间。慢慢听，会发现旋律再次出现时，乐器和声部已经换了位置。', 'https://music.apple.com/cn/song/1842725101'),
    song('遇见', '孙燕姿 · 国语流行',
      '孙燕姿把等待与偶遇唱得很轻，主歌像在低声说话，副歌才把旋律拉长。适合听同一句式变长时情绪怎样转折。', 'https://music.apple.com/cn/song/578524975'),
    song('十面埋伏', '张强 · 琵琶独奏',
      '这首传统琵琶武曲让节奏承担了不少叙事。留意弹拨的短促重音、接连不断的密集音型，以及忽然松开的停顿。', 'https://classical.music.apple.com/cn/album/1784616125'),
    song('知足', '五月天 · 国语流行',
      '乐队把一段关于珍惜和放手的心情，从安静的叙述渐渐推到副歌。可以留意同一段旋律在反复时如何累积情绪。', 'https://music.apple.com/cn/song/1554431591'),
    song('梁祝', '何占豪、陈钢作曲 · 吕思清小提琴、中国交响乐团',
      '协奏曲把梁山伯与祝英台的故事写给独奏小提琴和乐队。主题舒展开来时，可以留意独奏与乐队彼此应答的方式。', 'https://classical.music.apple.com/cn/album/1206144904'),
    song('十年', '陈奕迅 · 国语流行',
      '歌曲写两个人从亲近走向陌生。陈奕迅的声音在副歌里仍有克制，用换气和停顿留出了回忆的余地。', 'https://music.apple.com/us/song/542922095'),
    song('二泉映月', '华彦钧作曲 · 宋飞演奏',
      '二胡反复展开一段旋律，越往后弓法和力度的变化越明显。细听同一条旋律在不同强弱下为何会有不同的重量。', 'https://music.apple.com/cn/song/1757771849'),
    song('后来', '刘若英 · 国语流行',
      '这首抒情歌回望年轻时没能理解的感情。辨识度很高的副歌在全曲几次回来，每次都接在不同的回忆之后。', 'https://music.apple.com/cn/song/1510693604'),
    song('赛马', '孔艳艳 · 二胡独奏',
      '急促的节奏让人想到马蹄声，短促的弓音和舒展的旋律时常交替。留意二胡如何用不同的运弓来改变声音的速度感。', 'https://music.apple.com/cn/song/1686349557'),
    song('海阔天空', 'Beyond · 粤语摇滚',
      '从较收敛的开头到乐队和人声一同放开的副歌，这首歌把犹疑与坚持唱在同一条旋律线上。', 'https://music.apple.com/us/song/79668657'),
    song('彩云追月', '中国广播民族乐团 · 民乐合奏',
      '旋律流畅，节奏有轻轻摇摆的感觉。留意主题在不同声部之间怎样交接，合奏的色彩也随之变化。', 'https://music.apple.com/us/song/1836382712'),
    song('隐形的翅膀', '张韶涵 · 现场版',
      '歌中写在挫折后重拾信心。这个现场版本里，声线从主歌的收敛逐步上扬，可以留意副歌怎样托起情绪。', 'https://music.apple.com/cn/song/556496100'),
    song('倔强', '五月天 · 国语摇滚',
      '这首歌写在受挫时如何守住自己的选择。乐队把主歌到副歌的起伏做得很明显，鼓和吉他把旋律一起往前推。', 'https://music.apple.com/cn/song/1554431609'),
    song('彝族舞曲', '王惠然作曲 · 于源春琵琶演奏',
      '较舒缓的段落和节奏鲜明的段落轮流出现，呈现出舞曲的层次。琵琶的拨弦有时连成线，有时短促有力。', 'https://classical.music.apple.com/cn/album/1784616125')
  ];

  const firstDay = Date.UTC(2026, 10, 30);
  const dayMs = 24 * 60 * 60 * 1000;

  function nextRandom(state) {
    return (Math.imul(state, 1664525) + 1013904223) >>> 0;
  }

  function pickDaily(entries, offset, seed) {
    const count = entries.length;
    const round = Math.floor(offset / count);
    const position = offset - round * count;
    const midpoint = Math.floor(count / 2);

    function lastIndex(cycle) {
      // 轮末从两组条目交替抽取，保证相邻轮次的完整顺序不同。
      const even = cycle % 2 === 0;
      const start = even ? 0 : midpoint;
      const size = even ? midpoint : count - midpoint;
      const state = nextRandom(Math.imul(cycle, 0x9e3779b9) + seed);
      return start + Math.floor(state / 2 ** 32 * size);
    }

    const last = lastIndex(round);
    if (position === count - 1) return entries[last];

    const order = entries.filter((_, index) => index !== last);
    let state = Math.imul(round, 0x9e3779b9) + seed;
    for (let index = order.length - 1; index > 0; index--) {
      state = nextRandom(state);
      const swap = Math.floor(state / 2 ** 32 * (index + 1));
      [order[index], order[swap]] = [order[swap], order[index]];
    }
    if (order[0] === entries[lastIndex(round - 1)]) {
      [order[0], order[1]] = [order[1], order[0]];
    }
    return order[position];
  }

  function forDate(date = new Date()) {
    const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const offset = (day - firstDay) / dayMs;
    return {
      poem: pickDaily(poems, offset, 0x6f21df51),
      place: pickDaily(places, offset, 0x3e9a30b7),
      song: pickDaily(songs, offset, 0xb9d360f3)
    };
  }

  function libraryEntries() {
    return [
      ...poems.map(({ title, subtitle, excerpt, description, url }) => ({
        id: `culture-poem:${title}`, title, note: [subtitle, excerpt, description].join('\n'), url
      })),
      ...places.map(({ title, subtitle, description, url }) => ({
        id: `culture-place:${title}`, title, note: [subtitle, description].join('\n'), url
      }))
    ];
  }

  const api = { forDate, libraryEntries };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TodayCulture = api;
})(typeof globalThis === 'object' ? globalThis : this);
