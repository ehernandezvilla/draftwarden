// Calls the Next.js site. Never throws: a site outage must not block saving.
module.exports = {
  notify(record, action, shouldNotify) {
    const url = $os.getenv('NEXTJS_POCKETBASE_WEBHOOK_URL')
    const secret = $os.getenv('POCKETBASE_WEBHOOK_SECRET')
    if (!shouldNotify || !url || !secret) return

    // JSON fields arrive as raw bytes here, so parse the text form.
    let tags = []
    try {
      tags = JSON.parse(record.getString('tags')) || []
    } catch (_) {}

    try {
      const response = $http.send({
        url: url,
        method: 'POST',
        timeout: action === 'publish' ? 60 : 10,
        headers: {
          'Content-Type': 'application/json',
          'X-Pocketbase-Webhook-Secret': secret,
        },
        body: JSON.stringify({
          action: action,
          id: record.id,
          title: record.getString('title'),
          description: record.getString('description'),
          content: action === 'publish' ? record.getString('content') : '',
          slug: record.getString('slug'),
          locale: record.getString('locale'),
          tags: tags,
          autoPublishLinkedIn: record.getBool('autoPublishLinkedIn'),
        }),
      })
      if (response.statusCode >= 400) console.log('Webhook failed with status', response.statusCode)
    } catch (err) {
      console.log('Failed to call the Next.js webhook:', err)
    }
  },
}
