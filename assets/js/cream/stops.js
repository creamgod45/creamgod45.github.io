// 每一站：鏡頭看哪裡、奶油擠到哪裡停。座標跟 lettering.js 一樣，id 對到 index.html 的 data-stop。
//   look   [中心 x, 中心 y, 主角多寬, 主角多高]，主角會整個放進畫面上空出來的那一塊
//   tip    擠到離這個點最近的地方停下來
//   tilt   鏡頭斜幾度（0 = 從正上方看）；turn 往旁邊轉幾度
//   follow 前往這一站的路上，多緊跟著擠花嘴；back 路上拉多遠
//   label  拉遠看的時候，名字放在哪裡
export const STOPS = [
  { id: 'hero', tip: [220, 92], look: [128, 96, 270, 250], tilt: 34, turn: -6 },
  { id: 'boarderless', name: 'BoarderLess', label: [250, 234], tip: [298, 49], look: [246, 92, 172, 200], tilt: 32 },
  { id: 'language', name: 'LanguageManager', label: [374, 176], tip: [401, 56], look: [340, 70, 160, 180], tilt: 32 },
  { id: 'framework', name: 'CGWebFramework', label: [500, 218], tip: [549, 56], look: [474, 86, 170, 200], tilt: 30 },
  { id: 'minecraft', name: 'Minecraft 外掛', label: [652, 246], tip: [702, -3], look: [634, 98, 190, 220], tilt: 30 },
  { id: 'works', name: '全部專案', label: [44, -394], tip: [132, -341], look: [84, -226, 230, 270], tilt: 28, follow: 0.72, back: 0.55 },
  { id: 'pits', name: '36 個坑', label: [236, -394], tip: [335, -259], look: [248, -292, 176, 170], tilt: 32 },
  { id: 'notes', name: '開發筆記', label: [404, -394], tip: [458, -323], look: [396, -250, 170, 240], tilt: 30 },
  { id: 'about', name: '關於我', label: [566, -394], tip: [580, -351], look: [556, -250, 180, 240], tilt: 30 },
  { id: 'contact', name: '聯絡', label: [806, -394], tip: [660, -315], look: [712, -250, 220, 240], tilt: 28 },
];
/** 拉遠看全名 */
export const OVERVIEW = { look: [402, -80, 920, 640], tilt: 15 };
