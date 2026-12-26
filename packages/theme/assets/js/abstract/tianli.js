async function requestTianliSummary(article, settings, signal) {
    const baseLength = Number(settings.basicWordCount) || 1000;
    const variation = Math.max(0, Number(settings.randomNum) || 0);
    const limit = Math.max(10, Math.min(2000, baseLength + Math.floor(Math.random() * variation)));
    const excerpt = [document.title];
    for (const paragraph of article.querySelectorAll('h1, h2, h3, h4, h5, p')) {
        excerpt.push(paragraph.innerText.replace(/https?:\/\/\S+/g, ''));
    }

    const response = await fetch('https://summary.tianli0.top/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'origin',
        signal,
        body: JSON.stringify({
            key: settings.keys,
            content: excerpt.join(' ').slice(0, limit),
            url: location.origin + location.pathname,
        }),
    });
    if (!response.ok) throw new Error('Tianli request failed');
    const { summary } = await response.json();
    if (typeof summary !== 'string' || !summary.trim()) throw new Error('Missing Tianli summary');
    return summary.trim();
}
