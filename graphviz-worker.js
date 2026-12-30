// Runs Graphviz away from the page, so that a big graph doesn't freeze it and can be stopped.
importScripts('./viz-global.js');

const loading = Viz.instance();
loading.then(() => postMessage({ ready: true }), (error) => postMessage({ failedToStart: String(error) }));

addEventListener('message', async ({ data: { text, engine } }) => {
  const viz = await loading;
  try {
    postMessage({ result: viz.render(text, { format: 'svg', engine }) });
  } catch (error) {
    postMessage({ crash: String(error) });
  }
});
