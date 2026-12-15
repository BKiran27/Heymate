const findButton = document.querySelector('#findBtn');
const toast = document.querySelector('#toast');

findButton?.addEventListener('click', () => {
  toast.textContent = 'Finding someone nearby…';
  toast.classList.add('show');

  window.setTimeout(() => {
    toast.textContent = 'No one is waiting right now — try again soon';
  }, 1800);

  window.setTimeout(() => toast.classList.remove('show'), 3800);
});

document.querySelectorAll('.icebreaker, .chat-input button').forEach((button) => {
  button.addEventListener('click', () => {
    if (button.classList.contains('send')) {
      toast.textContent = 'This is a preview chat';
    } else if (button.classList.contains('icebreaker')) {
      toast.textContent = 'A new icebreaker is ready';
    } else {
      toast.textContent = 'Choose a way to add something';
    }
    toast.classList.add('show');
    window.setTimeout(() => toast.classList.remove('show'), 2200);
  });
});
