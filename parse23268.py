import json
c=json.load(open('i23268c.json'))
print('comments:', len(c))
for x in c[-6:]:
    print('---', x['created_at'], x['user']['login'])
    print(x['body'][:600].replace(chr(13),''))
