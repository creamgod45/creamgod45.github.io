// 在畫面出現之前先跑（所以是一般 <script>，而且很小）：先決定口味、要不要開 3D，
// 網頁才不會先閃一下錯的顏色。什麼都不會傳出瀏覽器。
(() => {
  const root = document.documentElement;
  root.classList.replace('no-js', 'js');
  const params = new URLSearchParams(location.search);
  const saved = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null; // 無痕模式之類的情況不能存東西：用預設值
    }
  };

  const FLAVOURS = ['taro', 'berry', 'matcha', 'blueberry', 'cocoa']; // 顏色寫在 main.css
  const flavour = [params.get('flavour'), saved('cream:flavour')].find((f) => FLAVOURS.includes(f));
  if (flavour) root.dataset.flavour = flavour;

  let fx = saved('cream:3d');
  if (fx !== 'on' && fx !== 'off') fx = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : 'on';
  if (params.get('fx') === 'off') fx = 'off';
  root.dataset.fx = fx;

  // 3D 的檔案現在就開始下載，不用等其他程式讀到才發現
  if (fx === 'on') {
    for (const file of ['index', 'gl', 'mesh', 'toppings', 'lettering', 'stops']) {
      document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: `assets/js/cream/${file}.js` }));
    }
  }
})();
