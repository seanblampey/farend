// Farend is drawn with things that browsers learnt in 2023 and 2024. An older one would show half a page and then stop, so it gets a few
// plain words instead. They are put there the old way, because the browsers they are for know no other.
(function () {
  if (window.HTMLElement && HTMLElement.prototype.showPopover && window.URL && URL.canParse) return;
  document.documentElement.setAttribute('data-old', '');
  var main = document.createElement('main');
  main.className = 'old';
  var says = [
    ['h1', 'This browser is too old for Farend'],
    ['p', 'Farend needs Safari 17, Chrome or Edge 120, Firefox 125, or a newer one.'],
    ['p', 'Update this browser, or open the same address on another phone or computer.']
  ];
  for (var i = 0; i < says.length; i++) {
    var line = document.createElement(says[i][0]);
    line.appendChild(document.createTextNode(says[i][1]));
    main.appendChild(line);
  }
  document.getElementById('root').appendChild(main);
})();
