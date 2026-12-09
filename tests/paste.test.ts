import { expect, it } from "vitest";
import { htmlToMarkdown } from "../src/lib/paste";

it.each([
  [
    '<h2>Plan</h2><p>Buy <b>milk</b> and <a href="https://example.com/eggs">eggs</a></p><ul><li>one</li><li>two</li></ul>',
    "## Plan\n\nBuy **milk** and [eggs](https://example.com/eggs)\n\n- one\n- two",
  ],
  ["<p><em>a</em> <strong>b</strong></p><pre><code>x = 1</code></pre>", "_a_ **b**\n\n```\nx = 1\n```"],
  ["<ol start=\"3\"><li>a<ul><li>b</li></ul></li><li>c</li></ol>", "3. a\n   - b\n4. c"],
  ['<blockquote>q</blockquote><img src="x.png"><script>alert(1)</script><style>p{}</style>', "> q"],
  ["<span>plain</span>", null],
  ['<span style="color:red">just text</span><br><a name="x">anchor</a>', null],
])("converts %s", (html, md) => {
  expect(htmlToMarkdown(html)).toBe(md);
});
