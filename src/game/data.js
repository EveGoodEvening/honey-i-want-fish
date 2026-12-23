// Pure data: species, missions, gear, dialogue. No imports, so tests and tools can load it in Node.

/**
 * Species behaviour. len metres at scale 1 (matches the GLB), kg at scale 1 (scales with size³).
 * style: school | reef (territorial, hovers near a home rock) | ambush (sits in holes) | pelagic | crawl | squid
 * wary: metres at which a slow, quiet diver starts to worry it · hp vs. spear damage (gun level 0 = 34, brain shot ×4)
 * fight: 0 = comes straight in, 1 = long hard fight · price 元/kg at quality 2
 */
export const SPECIES = {
  redseabream: { name: '真鲷', glb: 'redseabream', style: 'reef', kg: 3.6, speed: 1.0, flee: 5.2, wary: 5.5, hp: 40, fight: 0.25, price: 62 },
  crimsonbream: { name: '血鲷', glb: 'crimsonbream', style: 'school', kg: 0.9, speed: 1.1, flee: 5, wary: 4.6, hp: 20, fight: 0, price: 48 },
  knifejaw: { name: '条石鲷', glb: 'knifejaw', style: 'reef', kg: 2.8, speed: 0.9, flee: 4.8, wary: 5.2, hp: 48, fight: 0.3, price: 96 },
  sevenband: { name: '七带石斑', glb: 'sevenband', style: 'ambush', kg: 18, speed: 0.7, flee: 6, wary: 6, hp: 120, fight: 0.6, price: 118 },
  redgrouper: { name: '赤点石斑', glb: 'redgrouper', style: 'ambush', kg: 1.4, speed: 0.6, flee: 4.6, wary: 4.2, hp: 28, fight: 0.1, price: 135 },
  hkgrouper: { name: '红斑', glb: 'hkgrouper', style: 'ambush', kg: 2.1, speed: 0.6, flee: 4.6, wary: 4.4, hp: 32, fight: 0.15, price: 168 },
  parrot: { name: '鹦嘴鱼', glb: 'parrot', style: 'reef', kg: 4.2, speed: 1.2, flee: 5, wary: 5, hp: 44, fight: 0.25, price: 40 },
  trevally: { name: '六带鲹', glb: 'trevally', style: 'school', kg: 4, speed: 2.0, flee: 7.5, wary: 6, hp: 50, fight: 0.45, price: 44 },
  amberjack: { name: '黄条鰤', glb: 'amberjack', style: 'pelagic', kg: 14, speed: 2.4, flee: 8.5, wary: 5.6, hp: 95, fight: 0.7, price: 82 },
  bluefin: { name: '蓝鳍金枪鱼', glb: 'bluefin', style: 'pelagic', kg: 165, speed: 4.2, flee: 12, wary: 6.4, hp: 230, fight: 1, price: 260 },
  squid: { name: '鱿鱼', glb: 'squid', style: 'squid', kg: 1.6, speed: 0.8, flee: 6.5, wary: 4.5, hp: 16, fight: 0.05, price: 90 },
  lobster: { name: '龙虾', glb: 'lobster', style: 'crawl', kg: 1.3, speed: 0.15, flee: 1.6, wary: 2, hp: 20, fight: 0, price: 210, grab: true },
  sardine: { name: '沙丁鱼', glb: 'sardine', style: 'school', kg: 0.09, speed: 1.6, flee: 6, wary: 5, hp: 5, fight: 0, price: 12, ambient: true },
  mackerel: { name: '鲐鱼', glb: 'mackerel', style: 'school', kg: 0.7, speed: 2.0, flee: 7, wary: 5, hp: 14, fight: 0, price: 18 },
  barracuda: { name: '梭子鱼', glb: 'barracuda', style: 'school', kg: 1.0, speed: 1.6, flee: 7, wary: 5.5, hp: 18, fight: 0.05, price: 30 },
  wrasse: { name: '花鳍副海猪鱼', glb: 'wrasse', style: 'reef', kg: 0.25, speed: 0.9, flee: 4, wary: 3, hp: 8, fight: 0, price: 20, ambient: true },
  lionfish: { name: '环纹蓑鲉', glb: 'lionfish', style: 'reef', kg: 0.6, speed: 0.25, flee: 1.2, wary: 1.5, hp: 14, fight: 0, price: 88, sting: 14 },
  moray: { name: '裸胸鳝', glb: 'moray', style: 'moray', kg: 5, speed: 0.4, flee: 3, wary: 2.4, hp: 60, fight: 0.3, price: 26, bite: 16 },
};

/** Predators. len metres; dmg per bite; turn rad/s; courage: share of hp lost before it breaks off. */
export const PREDATORS = {
  blacktip: { name: '黑边鳍真鲨', glb: 'blacktip', len: 2.1, hp: 110, speed: 2.2, charge: 8.5, turn: 1.5, dmg: 14, courage: 0.35 },
  mako: { name: '尖吻鲭鲨', glb: 'mako', len: 3.2, hp: 220, speed: 3.4, charge: 13, turn: 1.5, dmg: 24, courage: 0.45 },
  hammerhead: { name: '无沟双髻鲨', glb: 'hammerhead', len: 4.2, hp: 260, speed: 2.4, charge: 8.5, turn: 1.3, dmg: 22, courage: 0.4 },
  greatwhite: { name: '大白鲨', glb: 'greatwhite', len: 5.6, hp: 520, speed: 2.6, charge: 11.5, turn: 1.0, dmg: 38, courage: 0.5 },
  megalodon: { name: '巨齿鲨', glb: 'megalodon', len: 17, hp: 2600, speed: 4.0, charge: 14, turn: 0.62, dmg: 55, courage: 1, boss: true },
};

/** need: species -> count. weather → src/gfx/skies.js. spawn: predators present. */
export const MISSIONS = [
  { day: 1, id: 'bream', dish: '清蒸真鲷', need: { redseabream: 3 }, weather: 'morning', place: '东侧珊瑚礁 · 8–16 米', predators: [], pay: 300,
    order: [['wife', '老公，我想吃鱼了。'], ['me', '楼下超市有。'], ['wife', '我说的是「鱼」，不是「冻过的鱼」。'], ['me', '……我去开船。'], ['wife', '真鲷！清蒸！三条！爱你！']],
    hint: '慢慢靠近，别猛蹬脚蹼。瞄准头部，一枪毙命的鱼最鲜。',
    react: ['三条都熟过头了……没事，我就着酱油吃。', '嗯！有海的味道。明天还能吃到吗？', '老公！这是我吃过最鲜的鱼！我已经想好明天点什么了。'] },
  { day: 2, id: 'grouper', dish: '红烧石斑', need: { sevenband: 1, knifejaw: 3 }, weather: 'noon', place: '礁盘边缘的洞穴 · 12–25 米', predators: ['blacktip', 'blacktip'], pay: 700,
    order: [['wife', '老公，隔壁王姐说她老公昨天钓了条石斑。'], ['me', '哦？多大？'], ['wife', '不重要。我们家的要比她家的大。'], ['me', '……'], ['wife', '再配三条石鲷，摆盘好看。']],
    hint: '石斑躲在礁石下面。大鱼中枪会跑：它冲的时候松手，它累了再收线。血会引来鲨鱼。',
    react: ['王姐问我是不是鱼不太新鲜，我把她拉黑了。', '我拍照发朋友圈了，王姐没点赞。', '王姐刚打电话来问你是在哪个海钓的。我说：天赋。'] },
  { day: 3, id: 'lobster', dish: '蒜蓉龙虾', need: { lobster: 5 }, weather: 'dusk', place: '沉船与海藻林 · 25–33 米', predators: ['hammerhead', 'hammerhead'], pay: 1100,
    order: [['wife', '老公，我最近在减肥。'], ['me', '那今晚吃素？'], ['wife', '龙虾没有脂肪。'], ['me', '……几只？'], ['wife', '五只。一只你的，四只我的。减肥嘛。']],
    hint: '龙虾藏在沉船的阴影里，靠近按 E 用手抓。洞里不一定只有龙虾。',
    react: ['蒜放多了，虾放少了。不过我都吃完了。', '蒜蓉是灵魂！你的那只我帮你吃了哈。', '我宣布减肥圆满成功。明天继续减！'] },
  { day: 4, id: 'squid', dish: '爆炒鱿鱼', need: { squid: 6 }, weather: 'night', place: '沉船外坡 · 夜潜 20–35 米', predators: ['greatwhite'], pay: 1600,
    order: [['wife', '老公你睡了吗？'], ['me', '凌晨一点了。'], ['wife', '我也没睡，我饿了。鱿鱼，要大火爆炒的那种。'], ['me', '明早？'], ['wife', '鱿鱼晚上才出来。我查过了。']],
    hint: '鱿鱼喜欢灯光：打开手电 F，等它们自己过来。但喜欢灯光的不只是鱿鱼。',
    react: ['有点老了，像在嚼你的潜水服。', '夜宵就该是这个味道！你手怎么在抖？', '脆！嫩！香！……你说看见了什么？多大的鲨鱼？'] },
  { day: 5, id: 'tuna', dish: '蓝鳍金枪鱼刺身', need: { bluefin: 1 }, weather: 'blue', place: '断崖外的大蓝水 · 15–40 米', predators: ['mako', 'mako'], pay: 4000,
    order: [['wife', '老公，结婚纪念日快乐！'], ['me', '！！！……我当然记得。'], ['wife', '你忘了。没关系，大腹刺身可以原谅一切。'], ['me', '蓝鳍金枪鱼一条两百多斤。'], ['wife', '那就原谅两百多斤。']],
    hint: '金枪鱼从不停下，算好提前量。它会拖着你跑：绿区收线，红区松手。别让尖吻鲭鲨抢了你的晚饭。',
    react: ['原谅了一百斤，剩下的你欠着。', '好吃到我差点忘了你忘了。', '大腹入口即化……老公，我原谅你了。全部。明年也提前原谅了。'] },
  { day: 6, id: 'meg', dish: '「那条最大的」', need: { megalodon: 1 }, weather: 'storm', place: '海沟 · 60–90 米', predators: ['megalodon'], pay: 0,
    order: [['wife', '老公，新闻说你们那片海有条很大的鱼。'], ['me', '那不是鱼，那是巨齿鲨。灭绝三百万年了。'], ['wife', '鲨鱼也是鱼。'], ['me', '……'], ['wife', '家里锅够大。注意安全，早点回来吃饭。']],
    hint: '普通鱼枪打不穿它。用爆裂矛头：等它张嘴冲过来，打进嘴里，或者打鳃。撞击前按 Q 顶开，或侧向猛蹬躲开。',
    react: ['', '', '老公……我说的「最大的」，是巴掌大的那种最大的。'] },
];

/** Gear: three upgrades each; `v` indexed by level. */
export const GEAR = {
  tank: { name: '气瓶', unit: '秒', desc: '在水下待得更久', v: [150, 195, 250, 320], cost: [260, 700, 1600] },
  gun: { name: '鱼枪', unit: '伤害', desc: '威力更大、射得更远、线更结实', v: [34, 48, 66, 90], range: [9, 12, 15, 19], line: [1, 1.25, 1.55, 2], cost: [350, 900, 2200] },
  fins: { name: '脚蹼', unit: '米/秒', desc: '游得更快，蹬水更安静', v: [2.1, 2.5, 2.9, 3.4], cost: [220, 600, 1400] },
  bag: { name: '鱼护', unit: '公斤', desc: '一趟带回更多', v: [25, 45, 90, 240], cost: [180, 450, 1000] },
  suit: { name: '潜水服', unit: '生命', desc: '更抗咬，深处更省气', v: [100, 130, 165, 210], cost: [240, 750, 1800] },
  torch: { name: '手电', unit: '流明', desc: '照得更远更亮', v: [60, 110, 180, 260], cost: [120, 350, 800] },
};

export const QUALITY = ['', '一般', '新鲜', '极鲜'];
export const PRICE_Q = [0, 0.6, 1, 1.6];
/** Air multiplier at a depth (m). */
export const airRate = (depth, suit = 0) => 1 + Math.max(0, depth) / (38 + suit * 12);
export const BLACKOUT = {
  air: ['老婆：你醒啦？王姐的老公把你捞上来的。鱼呢？', '老婆：没气了要早点上来！鱼没了可以再抓，老公没了……也可以再抓。开玩笑的。'],
  hurt: ['老婆：你去抓鱼，还是鱼抓你？', '老婆：伤口包好了。鲨鱼吃饱了吗？那我还没有。'],
};
