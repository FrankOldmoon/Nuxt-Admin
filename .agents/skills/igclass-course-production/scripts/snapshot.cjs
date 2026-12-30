const {Client}=require('pg')
async function snapshot(cfg){
  const client=new Client({connectionString:process.env.IGCLASS_LOCAL_DB||'postgres://postgres:postgres@localhost:5432/nuxt_igclass',connectionTimeoutMillis:5000,statement_timeout:20000})
  await client.connect()
  const q=async(sql,arg)=>(await client.query(sql,[arg])).rows
  try{
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const rows=await q(`SELECT i.code,i.type,i.difficulty,i.tags->>0 as paper,(payload->>'point')::int AS marks,
      payload#>'{meta,assessment}' AS assessment,payload#>'{meta,syllabusCodes}' AS tags,coalesce(payload#>>'{options,aiRubric}','false')='true' AS ai,
      coalesce(payload#>>'{options,selfAssess}','false')='true' AS manual
      FROM igclass_items i JOIN igclass_subjects s ON i.subject_id=s.id WHERE s.slug=$1 AND i.category='question'`,cfg.slug)
    const sections=await q('SELECT id,doc_id,meta,content FROM doc_sections WHERE deleted_at IS NULL AND id=ANY($1)',cfg.lessons.map(l=>l.section))
    const blocks=await q('SELECT id,title,content FROM doc_blocks WHERE deleted_at IS NULL AND id=ANY($1)',sections.flatMap(s=>s.content.content.map(n=>n.attrs?.id).filter(Boolean)))
    return {rows,sections,blocks:new Map(blocks.map(b=>[b.id,b]))}
  }finally{await client.end()}
}
module.exports={snapshot}
