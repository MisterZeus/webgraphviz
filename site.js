(() => {
  const byId = (id) => document.getElementById(id);
  const graphText = byId('graphviz_data');
  const generateButton = byId('generate_btn');
  const stopButton = byId('stop_btn');
  const restoreButton = byId('restore_btn');
  const sampleButtons = document.querySelectorAll('.sample');
  const status = byId('status');
  const messages = byId('messages');
  const layout = byId('layout');
  const downloads = byId('downloads');
  const graph = byId('graphviz_svg_div');

  // The only things Graphviz needs for a drawing. Its output can also hold whatever a graph's
  // author smuggled in through an attribute such as fontname, so everything else is dropped.
  const DRAWING_ELEMENTS = new Set(['svg', 'g', 'title', 'a', 'path', 'polygon', 'polyline', 'ellipse',
    'circle', 'rect', 'line', 'text', 'tspan', 'defs', 'linearGradient', 'radialGradient', 'stop']);

  // Removes anything that isn't part of a drawing, and links that could run code. Graphviz writes
  // gradient colours as inline styles, which the page's security policy blocks, so they become attributes.
  function cleanDrawing(svg) {
    for (const element of [svg, ...svg.querySelectorAll('*')]) {
      if (!DRAWING_ELEMENTS.has(element.localName)) {
        element.remove();
        continue;
      }
      const [, colour, opacity] = element.getAttribute('style')?.match(/^stop-color:([^;]+);stop-opacity:([\d.]+)/) ?? [];
      if (element.localName === 'stop' && colour) {
        element.setAttribute('stop-color', colour);
        element.setAttribute('stop-opacity', parseFloat(opacity));
      }
      for (const { name, value } of [...element.attributes]) {
        const isLink = name === 'href' || name === 'xlink:href';
        // Odd names come only from smuggled markup, and would make a saved file unreadable.
        if (/^on|^[^a-z]|[^\w:-]/i.test(name) || name === 'style' || (isLink && !isSafeLink(value))) element.removeAttribute(name);
      }
    }
  }

  function isSafeLink(link) {
    try {
      return ['http:', 'https:', 'mailto:'].includes(new URL(link, location.href).protocol);
    } catch {
      return false;
    }
  }

  let worker;
  let drawing = false;
  let slowTimer;

  // Also used to stop a drawing, as ending the worker is the only way to interrupt Graphviz.
  function startGraphviz() {
    worker?.terminate();
    finishDrawing();
    worker = new Worker('./graphviz-worker.js');
    worker.addEventListener('message', ({ data }) => {
      if (data.ready) {
        generateButton.textContent = 'Generate graph';
        for (const button of [generateButton, ...sampleButtons]) button.disabled = false;
      } else if (data.failedToStart) {
        failToStart(data.failedToStart);
      } else if (data.crash) {
        console.warn(data.crash);
        // A crash can leave Graphviz's memory in a mess, so start afresh.
        startGraphviz();
        status.textContent = 'This graph is too big or complex for this page to draw. Try one with fewer links.';
      } else {
        finishDrawing();
        showResult(data.result);
      }
    });
    worker.addEventListener('error', (event) => failToStart(event.message));
  }

  function failToStart(reason) {
    console.warn(reason);
    finishDrawing();
    worker = null;
    generateButton.textContent = 'Generate graph';
    for (const button of [generateButton, ...sampleButtons]) button.disabled = true;
    status.textContent = 'Graphviz could not start. Try reloading the page, or a newer browser.';
  }

  function finishDrawing() {
    drawing = false;
    clearTimeout(slowTimer);
    stopButton.hidden = true;
  }

  function drawGraph() {
    // Graphviz could not start, and the page already says so.
    if (!worker) return;
    if (drawing) startGraphviz();
    status.textContent = '';
    messages.hidden = downloads.hidden = graph.hidden = true;
    graph.replaceChildren();
    drawing = true;
    slowTimer = setTimeout(() => {
      status.textContent = 'Still drawing. Big graphs can take minutes.';
      stopButton.hidden = false;
    }, 1000);
    worker.postMessage({ text: graphText.value, engine: layout.value });
  }

  function showResult(result) {
    // Graphviz has only a few fonts' measurements, so it guesses text widths for the rest and
    // says so for nearly every font and accent. The graph is still drawn, so leave those out.
    const complaints = result.errors.filter(({ message }) => !/no hard-coded metrics|non-ASCII character/.test(message));
    messages.textContent = complaints.map(({ level, message }) => `${level === 'error' ? 'Error' : 'Warning'}: ${message}`).join('\n');
    messages.hidden = !complaints.length;

    if (result.status !== 'success') {
      status.textContent = complaints.length ? 'Graphviz could not draw this graph:'
        : 'No graph found. It should look something like this: digraph { a -> b }';
      return;
    }

    // A document made by DOMParser is inert: nothing in it runs or loads. It is read as HTML
    // because Graphviz doesn't escape every attribute, which would stop an XML parser.
    const svg = new DOMParser().parseFromString(result.output, 'text/html').querySelector('svg');
    cleanDrawing(svg);
    graph.append(svg);
    downloads.hidden = graph.hidden = false;

    const nodes = graph.querySelectorAll('.node').length;
    const edges = graph.querySelectorAll('.edge').length;
    const drawn = `${nodes} ${nodes === 1 ? 'node' : 'nodes'} and ${edges} ${edges === 1 ? 'edge' : 'edges'}`;
    if (complaints.some(({ level }) => level === 'error')) status.textContent = `Graphviz found an error, so only part of the graph may be drawn (${drawn}):`;
    else if (complaints.length) status.textContent = `Graph drawn, with warnings (${drawn}):`;
    else status.textContent = `Graph drawn: ${drawn}.`;
  }

  function save(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    // The browser may still be reading it just after the click.
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  const svgFile = () => new Blob([new XMLSerializer().serializeToString(graph.querySelector('svg'))], { type: 'image/svg+xml' });

  byId('svg_btn').addEventListener('click', () => save(svgFile(), 'graph.svg'));
  byId('png_btn').addEventListener('click', async () => {
    const picture = new Image();
    picture.src = URL.createObjectURL(svgFile());
    try {
      await picture.decode();
      // Double size, to look sharp, but within what phones' browsers can draw.
      const { naturalWidth: width, naturalHeight: height } = picture;
      const scale = Math.min(2, Math.sqrt(16e6 / (width * height)), 8000 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(width * scale));
      canvas.height = Math.max(1, Math.floor(height * scale));
      canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
      const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!png) throw new Error('The browser made no PNG');
      save(png, 'graph.png');
    } catch (error) {
      console.warn(error);
      status.textContent = 'This graph could not be saved as PNG. Try SVG instead.';
    } finally {
      URL.revokeObjectURL(picture.src);
    }
  });

  layout.addEventListener('change', drawGraph);

  // Choosing a sample replaces the text, so the person's own graph is kept until they bring it
  // back or write another. Text the page put there itself isn't worth keeping.
  let pageText = graphText.defaultValue;
  let ownGraph = '';

  // Only what the person typed is stored, so samples don't replace it. Browsers can refuse
  // storage, and then the graph just isn't kept.
  const STORAGE_KEY = 'webgraphviz-graph';
  try {
    graphText.value = localStorage.getItem(STORAGE_KEY) ?? graphText.value;
  } catch (error) {
    console.warn(error);
  }
  function storeGraph() {
    try {
      if (graphText.value.trim()) localStorage.setItem(STORAGE_KEY, graphText.value);
      else localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      console.warn(error);
    }
  }
  graphText.addEventListener('input', storeGraph);

  generateButton.addEventListener('click', drawGraph);
  stopButton.addEventListener('click', () => {
    startGraphviz();
    status.textContent = 'Stopped.';
    generateButton.focus();
  });
  restoreButton.addEventListener('click', () => {
    graphText.value = ownGraph;
    // An edited sample may have been stored in its place.
    storeGraph();
    restoreButton.hidden = true;
    graphText.focus();
    drawGraph();
  });
  for (const button of sampleButtons) {
    button.addEventListener('click', () => {
      if (graphText.value.trim() && graphText.value !== pageText) {
        ownGraph = graphText.value;
        restoreButton.hidden = false;
      }
      graphText.value = pageText = byId(button.dataset.sample).textContent.trim();
      drawGraph();
    });
  }
  startGraphviz();
})();
