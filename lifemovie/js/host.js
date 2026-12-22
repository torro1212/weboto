/* LifeMovie: the site has one address. A visit to www.lifemovie.co.il moves to lifemovie.co.il and keeps the page it asked for. */
(() => { if (location.hostname === 'www.lifemovie.co.il') location.replace('https://lifemovie.co.il' + location.pathname + location.search + location.hash); })();
