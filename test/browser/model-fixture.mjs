import { createServer } from 'node:http'

// Only the external model is simulated. Chat resolves permissions, executes
// the offered student search tool and renders its real database results.
createServer(async (request, response) => {
  if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
    response.writeHead(404).end()
    return
  }
  try {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const { messages, tools } = JSON.parse(Buffer.concat(chunks).toString())
    const message = { role: 'assistant', content: 'Student search completed.' }
    if (!messages.some(item => item.role === 'tool')) {
      const search = tools?.find(tool => tool.function.description.includes('按姓名、学号或班级搜索'))
      if (!search) throw new Error('Student search was not offered')
      message.tool_calls = [{ id: 'ci-students', type: 'function', function: { name: search.function.name, arguments: '{}' } }]
    }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message }] }))
  } catch (error) {
    console.error(error.message)
    response.writeHead(400).end()
  }
}).listen(3032, '127.0.0.1')
