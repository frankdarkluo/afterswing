// 镜像 (spec.md 8, owner 12-10): the text turns with the figure. 左 and 右 swap and a clock hour h becomes 12 − h, also in the image
// descriptions; 左右 (both sides, as in 左右交替) keeps its order, and 参考资料 keep their authors' titles. A second call turns it all
// back. Used by prototype.html and cards.html, which flip the figures themselves.
function mirrorText(root) {
  const hour = (h) => (h > 0 && h < 12 ? 12 - h : h);
  const swap = (s) => s.replace(/左右|右左|[左右]/g, (m) => ({ 左: "右", 右: "左" })[m] || m).replace(/\d+(?=\s*点)/g, hour);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), texts = [];
  while (walk.nextNode()) if (!walk.currentNode.parentElement.closest(".refs + ul")) texts.push(walk.currentNode);
  // an hour in its own element, as in <span class="num">11</span> 点
  texts.forEach((t, i) => (t.data = /^\d+$/.test(t.data) && /^\s*点/.test(texts[i + 1]?.data) ? hour(t.data) : swap(t.data)));
  for (const img of root.querySelectorAll("img[alt]")) img.alt = swap(img.alt);
}
