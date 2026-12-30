# WebGraphviz

WebGraphviz is Graphviz in the browser.

https://greeky.org/webgraphviz/

![image](https://github.com/zackees/webgraphviz/assets/6856673/4fb2c899-0068-4c8f-8771-602454308881)

## Credits

- Forked from [zackees/webgraphviz](https://github.com/zackees/webgraphviz) by Zachary Vorhies (MIT, see [LICENSE](LICENSE)).
- `viz.js` is a build of [Viz.js](https://github.com/mdaines/viz-js), containing [Graphviz](https://graphviz.org/) 2.28.0. Both have licences of their own. The one change made here is that it looks up its own functions without `eval`, which the page's security policy blocks.
