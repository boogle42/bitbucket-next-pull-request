document.getElementById('nextPR').addEventListener('click', goToNextPR);

async function goToNextPR() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab.url && tab.url.includes('bitbucket.org')) {
      // Send message to content script to trigger navigation
      chrome.tabs.sendMessage(tab.id, { action: 'goToNextPR' }, (response) => {
        if (chrome.runtime.lastError) {
          console.error('Error:', chrome.runtime.lastError);
          // Fallback: reload the tab to inject the script
          chrome.tabs.reload(tab.id);
        }
        window.close(); // Close popup
      });
    } else {
      // Not on Bitbucket, navigate to Bitbucket
      chrome.tabs.update(tab.id, { url: 'https://bitbucket.org/' });
      window.close();
    }
  } catch (error) {
    console.error('Error navigating to next PR:', error);
    window.close();
  }
}