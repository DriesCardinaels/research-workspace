"""Bounded execution of installation-owned JavaScript toolbar functions using Node.js."""
from html.parser import HTMLParser
import json
from pathlib import Path
import shutil
import subprocess


class HeadingText(HTMLParser):
    """Extract heading text while ignoring script/style content; never render HTML."""

    def __init__(self):
        """@param None. @pre None. @post Empty parser. @return None. @throws None."""
        super().__init__(convert_charrefs=True)
        self.parts, self.hidden = [], 0

    def handle_starttag(self, tag, attrs):
        """@param tag,attrs: Parser tokens. @pre Parsing. @post Unsafe text hidden.
        @return None. @throws None. Related: heading-only plain text extraction.
        """
        if tag in ('script', 'style'):
            self.hidden += 1

    def handle_endtag(self, tag):
        """@param tag: Closing tag. @pre Parsing. @post Visibility restored.
        @return None. @throws None. Related: handle_starttag.
        """
        if tag in ('script', 'style'):
            self.hidden = max(0, self.hidden - 1)

    def handle_data(self, data):
        """@param data: Literal text. @pre Parsing. @post Visible text collected.
        @return None. @throws None. Related: contents.
        """
        if not self.hidden:
            self.parts.append(data)


def run_toolbar(data):
    """Run an installed action or discover its contract without a browser.

    @param data: Bounded JSON-compatible request. @pre Caller authorized project access.
    @post No project files are read or written. HTML fragments are parsed only as text.
    @return dict: Catalog or transformed text. @throws ValueError,OSError: Worker or input failure.
    """
    output = _run(data)
    if 'heading_html' in output:
        headings = []
        for fragment in output['heading_html']:
            parser = HeadingText()
            parser.feed(fragment)
            parser.close()
            headings.append(''.join(parser.parts))
        return _run({**data, 'heading_text': headings})
    return output


def _run(data):
    """Run shared browser algorithms without a browser or shell.

    @param data: JSON-compatible action/catalog input, never executable source.
    @pre Input size bounded by the application service.
    @post No project files are passed to or written by the worker.
    @return dict: Computed text/catalog. @throws ValueError,OSError: Missing Node,
    timeout, invalid source or worker failure. Related: SourceActions.
    """
    node = shutil.which('node')
    if not node:
        raise ValueError('Source toolbar actions require Node.js 18+ on PATH. Raw text and note APIs remain available.')
    try:
        result = subprocess.run([node, '--max-old-space-size=256', str(Path(__file__).with_name('source_tools.mjs'))],
                                input=json.dumps(data).encode(), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                timeout=10, check=False)
    except subprocess.TimeoutExpired as error:
        raise ValueError('Source toolbar computation timed out; no source was saved.') from error
    if result.returncode:
        raise ValueError('Source toolbar worker failed; no source was saved.')
    output = json.loads(result.stdout)
    if 'error' in output:
        raise ValueError(output['error'])
    return output
