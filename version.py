"""페이지가 부르는 파일의 주소에 내용의 해시를 붙인다. 파일이 바뀌면 주소도 바뀌어, 예전 꾸밈이 새 페이지에 섞이지 않는다."""
import hashlib, pathlib, re

here = pathlib.Path(__file__).parent
for page in here.glob('*.html'):
    old = page.read_text('utf-8')
    new = re.sub(r'(href|src)="(style\.css|sky\.js|reviews\.js)(?:\?v=\w+)?"', lambda m: f'{m[1]}="{m[2]}?v={hashlib.sha256((here / m[2]).read_bytes()).hexdigest()[:8]}"', old)
    if new != old:
        page.write_text(new, 'utf-8')
        print(page.name)
