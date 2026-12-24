const api = globalThis.browser ?? globalThis.chrome;

function t(key, fallback = '') {
  try {
    const msg = api?.i18n?.getMessage?.(key);
    return msg || fallback;
  } catch {
    return fallback;
  }
}

document.title = t('extName', document.title);
for (const el of document.querySelectorAll('[data-i18n]')) {
  el.textContent = t(el.dataset.i18n, el.textContent);
}

document.getElementById('nextPR').addEventListener('click', goToNextPR);

async function goToNextPR() {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;
    if (tab.url && tab.url.includes('bitbucket.org')) {
      try {
        // Send message to content script to trigger navigation
        await api.tabs.sendMessage(tab.id, { action: 'goToNextPR' });
      } catch (err) {
        console.info('Could not reach content script, reloading tab:', err);
        // Fallback: reload the tab to inject the script
        await api.tabs.reload(tab.id);
      }
    } else {
      // Not on Bitbucket, navigate to Bitbucket
      await api.tabs.update(tab.id, { url: 'https://bitbucket.org/' });
    }
  } catch (error) {
    console.error('Error navigating to next PR:', error);
  } finally {
    window.close();
  }
}
