(async function(/** @type {import('test_runner').TestRunner} */ testRunner) {
  const {session, dp} = await testRunner.startHTML(`
    <style>
      body { margin: 0; }
      #scroller { width: 200px; height: 200px; overflow: scroll; }
      #target { width: 100px; height: 50px; }
      #other { width: 60px; height: 20px; }
    </style>
    <div id="scroller">
      <div style="height: 300px"></div>
      <div id="target"></div>
      <div style="height: 1000px"></div>
    </div>
    <div id="other"></div>
  `, 'Verifies Overlay.setPersistentOutline: an outline painted with the ' +
     'node\'s own scroll and clip, which adds nothing to the page.');

  // Overlay.enable is deliberately not called: the command must not need it.
  await dp.DOM.enable();
  const documentNodeId = (await dp.DOM.getDocument()).result.root.nodeId;
  async function backendNodeIdOf(selector) {
    const {result: {nodeId}} =
        await dp.DOM.querySelector({nodeId: documentNodeId, selector});
    return (await dp.DOM.describeNode({nodeId})).result.node.backendNodeId;
  }
  const target = await backendNodeIdOf('#target');
  const other = await backendNodeIdOf('#other');

  const line = {r: 118, g: 128, b: 255, a: 1};
  const fill = {r: 160, g: 168, b: 255, a: 0.2};
  const style = {color: line, width: 2, fillColor: fill};

  async function logOutlines(title) {
    const {result} = await dp.Overlay.getPersistentOutlinesForTest();
    testRunner.log(`${title}: ${JSON.stringify(result.outlines)}`);
  }
  function logError(title, response) {
    testRunner.log(`${title}: ${response.error ? response.error.message : 'no error'}`);
  }
  const pageState = () => session.evaluate(() => JSON.stringify({
    html: document.documentElement.outerHTML.length,
    elements: document.querySelectorAll('*').length,
    atTarget: document.elementFromPoint(50, 25) && document.elementFromPoint(50, 25).id,
    atOther: document.elementFromPoint(10, 210).id,
    scrollTop: document.getElementById('scroller').scrollTop,
  }));

  testRunner.log('\nBad parameters');
  logError('empty id', await dp.Overlay.setPersistentOutline({outlineId: '', backendNodeId: target, style}));
  logError('no node', await dp.Overlay.setPersistentOutline({outlineId: 'selected', style}));
  logError('unknown node', await dp.Overlay.setPersistentOutline({outlineId: 'selected', backendNodeId: 1000000, style}));
  await logOutlines('none yet');

  testRunner.log('\nTwo outlines');
  await session.evaluate(() => document.getElementById('scroller').scrollTop = 300);
  const before = await pageState();
  logError('selected', await dp.Overlay.setPersistentOutline({
    outlineId: 'selected', backendNodeId: target, style,
    bubble: {offsetX: 102, offsetY: -22, dotColor: {r: 0, g: 0, b: 0, a: 1}},
  }));
  logError('hover', await dp.Overlay.setPersistentOutline({outlineId: 'hover', backendNodeId: other, style}));
  await logOutlines('both');
  testRunner.log(`page unchanged: ${before === await pageState()}`);
  testRunner.log(before);

  testRunner.log('\nScrolling does not change what is painted');
  await session.evaluate(() => document.getElementById('scroller').scrollTop = 350);
  await logOutlines('after scroll');

  testRunner.log('\nhideHighlight leaves persistent outlines alone');
  await dp.Overlay.hideHighlight();
  await logOutlines('after hideHighlight');

  testRunner.log('\nMoving an outline by id');
  logError('hover to target', await dp.Overlay.setPersistentOutline({outlineId: 'hover', backendNodeId: target, style}));
  await logOutlines('moved');

  testRunner.log('\nLayout changes are followed');
  await session.evaluate(() => document.getElementById('target').style.width = '150px');
  await logOutlines('wider');

  testRunner.log('\nHidden and shown again');
  await dp.Overlay.setPersistentOutlinesHidden({hidden: true});
  await logOutlines('hidden');
  await dp.Overlay.setPersistentOutlinesHidden({hidden: false});
  await logOutlines('shown');

  testRunner.log('\nA node without a box, then a removed node');
  await session.evaluate(() => document.getElementById('target').style.display = 'none');
  await logOutlines('display none');
  await session.evaluate(() => document.getElementById('target').style.display = '');
  await logOutlines('box is back');
  await session.evaluate(() => document.getElementById('target').remove());
  await logOutlines('removed');

  testRunner.log('\nClearing');
  await dp.Overlay.clearPersistentOutlines({outlineId: 'hover'});
  await logOutlines('one left');
  await dp.Overlay.clearPersistentOutlines();
  await logOutlines('none left');

  testRunner.completeTest();
});
