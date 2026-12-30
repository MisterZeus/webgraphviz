(() => {
  const byId = (id) => document.getElementById(id);
  const graphText = byId('graphviz_data');
  const generateButton = byId('generate_btn');
  const restoreButton = byId('restore_btn');
  const sampleButtons = document.querySelectorAll('.sample');
  const status = byId('status');
  const messages = byId('messages');
  const graph = byId('graphviz_svg_div');

  // The only things Graphviz needs for a drawing. Its output can also hold whatever a graph's
  // author smuggled in through an attribute such as fontname, so everything else is dropped.
  const DRAWING_ELEMENTS = new Set(['svg', 'g', 'title', 'a', 'path', 'polygon', 'polyline', 'ellipse',
    'circle', 'rect', 'line', 'text', 'tspan', 'defs', 'linearGradient', 'radialGradient', 'stop']);

  // Removes anything that isn't part of a drawing, and links that could run code.
  function cleanDrawing(svg) {
    for (const element of [svg, ...svg.querySelectorAll('*')]) {
      if (!DRAWING_ELEMENTS.has(element.localName)) {
        element.remove();
        continue;
      }
      for (const { name, value } of [...element.attributes]) {
        const isLink = name === 'href' || name === 'xlink:href';
        if (/^on/i.test(name) || name === 'style' || (isLink && !isSafeLink(value))) element.removeAttribute(name);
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

  function explainFailure(error) {
    if (/memory/i.test(error?.message ?? error)) return 'This graph is too big for this page to draw. Try one with fewer links.';
    return 'No graph found. It should look something like this: digraph { a -> b }';
  }

  function drawGraph() {
    status.textContent = '';
    messages.hidden = graph.hidden = true;
    graph.replaceChildren();

    // viz.js reserves one byte per character, but accents and other scripts take more, which cut
    // the end off the graph. A padded comment means that only padding is lost.
    const text = graphText.value;
    const extraBytes = new TextEncoder().encode(text).length - text.length;

    let output;
    try {
      output = Viz(`${text}\n//${' '.repeat(extraBytes)}`, 'svg');
    } catch (error) {
      console.warn(error);
      status.textContent = explainFailure(error);
      return;
    }

    // Graphviz writes its errors and warnings before the drawing, and sometimes inside it.
    const start = output.indexOf('<?xml');
    const complaints = [start < 0 ? output : output.slice(0, start)];
    // A document made by DOMParser is inert: nothing in it runs or loads.
    const svg = start < 0 ? null : new DOMParser().parseFromString(output.slice(start), 'text/html').querySelector('svg');
    if (svg) {
      cleanDrawing(svg);
      for (const group of [svg, ...svg.querySelectorAll('g, a')]) {
        for (const node of [...group.childNodes]) {
          if (node.nodeType === Node.TEXT_NODE && node.data.trim()) {
            complaints.push(node.data);
            node.remove();
          }
        }
      }
      graph.append(svg);
      graph.hidden = false;
    }

    const complaint = complaints.map((text) => text.replaceAll('<unknown>:1: ', '').trim()).filter(Boolean).join('\n');
    messages.textContent = complaint;
    messages.hidden = !complaint;

    const nodes = graph.querySelectorAll('.node').length;
    const edges = graph.querySelectorAll('.edge').length;
    const drawn = `${nodes} ${nodes === 1 ? 'node' : 'nodes'} and ${edges} ${edges === 1 ? 'edge' : 'edges'}`;
    if (!svg) status.textContent = 'Graphviz could not draw this graph:';
    else if (/^Error/m.test(complaint)) status.textContent = `Graphviz found an error, so only part of the graph may be drawn (${drawn}):`;
    else if (complaint) status.textContent = `Graph drawn, with warnings (${drawn}):`;
    else status.textContent = `Graph drawn: ${drawn}.`;
  }

  // Choosing a sample replaces the text, so the person's own graph is kept until they bring it
  // back or write another. Text the page put there itself isn't worth keeping.
  let pageText = graphText.defaultValue;
  let ownGraph = '';

  generateButton.addEventListener('click', drawGraph);
  restoreButton.addEventListener('click', () => {
    graphText.value = ownGraph;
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
    button.disabled = false;
  }
  generateButton.textContent = 'Generate graph';
  generateButton.disabled = false;
})();
