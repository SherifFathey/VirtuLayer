/**
 * Author: Sherif Fathey
 * File: js/main.js
 * Description: Application entry point script. Initializes the user interface, binds global event listeners, and boots the VirtuLayer workspace when the DOM is fully loaded.
 */

document.addEventListener('DOMContentLoaded', () => {
  if (typeof initUI === 'function') {
    initUI();
  }
});
