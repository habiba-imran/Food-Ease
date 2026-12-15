import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TranscriptView } from '../static/js/transcripts.mjs';

function fixture() {
  const element = () => ({ dataset: {}, children: [], value: '',
    append(...children) { children.forEach(child => { child.parent = this; this.children.push(child); }); },
    set textContent(value) { this.value = value; this.children = []; },
    get textContent() { return this.value + this.children.map(child => child.textContent).join(''); },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); },
  });
  const container = Object.assign(element(), { scrollHeight: 0, scrollTop: 0, clientHeight: 20,
    querySelector() { return this.children.find(child => 'transcriptEmpty' in child.dataset); },
    ownerDocument: { createElement: element },
  });
  const view = new TranscriptView(container);
  return {container, view};
}
test('provider failures get a distinct terminal caption and cannot regress to partial text', () => {
  const {container, view} = fixture();
  const caption = {kind:'assistant', turnId:'turn', utteranceId:'speech', text:''};
  assert.equal(view.update({...caption, phase:'failed'}), true);
  assert.equal(container.children[0].dataset.phase, 'failed');
  assert.match(container.children[0].textContent, /جواب مکمل نہیں ہو سکا/);
  assert.doesNotMatch(container.children[0].textContent, /interrupted/);
  assert.equal(view.update({...caption, text:'late partial', phase:'updated'}), false);
});
test('genuine interruption preserves its label and partial spoken text', () => {
  const {container, view} = fixture();
  view.update({kind:'assistant', turnId:'turn', utteranceId:'speech', text:'آپ کے کارٹ', phase:'interrupted'});
  assert.equal(container.children[0].children[1].textContent, 'آپ کے کارٹ (interrupted)');
});

test('streaming updates retain one labelled bubble and keep Urdu direction independent', () => {
  const {container, view} = fixture();
  const caption = {kind:'user',turnId:'turn',utteranceId:'speech',text:'ایک',phase:'updated'};
  view.update(caption);
  const bubble = container.children[0];
  view.update({...caption,text:'ایک برگر چاہیے۔',phase:'completed'});
  assert.equal(container.children.length,1);
  assert.equal(container.children[0],bubble);
  assert.equal(bubble.children[0].textContent,'You');
  assert.equal(bubble.children[1].textContent,'ایک برگر چاہیے۔');
  assert.equal(bubble.children[1].dir,'auto');
  assert.equal(bubble.children[1].lang,'ur');
});

test('the first caption removes the empty state and later rows identify Zara', () => {
  const {container, view} = fixture();
  const empty = container.ownerDocument.createElement('div');
  empty.dataset.transcriptEmpty = '';
  container.append(empty);
  view.update({kind:'assistant',turnId:'turn',utteranceId:'speech',text:'How can I help?'});
  assert.equal(container.children.length,1);
  assert.equal(container.children[0].children[0].textContent,'Zara');
  assert.equal(container.children[0].children[1].lang,'en');
});
