// final_functional_test_live.js

const VoiceCall = require('./VoiceCall');
const CRMIntegration = require('./CRMIntegration');
const UI = require('./UI');

class LiveVoiceCallWithCRMSync {
  constructor() {
    this.voiceCall = new VoiceCall();
    this.crmIntegration = new CRMIntegration();
    this.ui = new UI();
  }

  async startLiveVoiceCall(ceoNumber) {
    try {
      // Establish voice call with CEO
      await this.voiceCall.connect(ceoNumber);
      this.ui.displayMessage('Voice call established with CEO');

      // Simulate live interaction
      const interactionData = await this.simulateInteraction();

      // Sync data to CRM
      await this.crmIntegration.sync(interactionData);
      this.ui.displayMessage('CRM sync completed successfully');
    } catch (error) {
      console.error('Error during live voice call with CEO -> CRM Sync:', error);
      this.ui.displayError('Failed to complete the interaction. Please try again.');
    }
  }

  async simulateInteraction() {
    // Simulate a real-time interaction
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        resolve({
          caller: 'CEO',
          data: 'Meeting notes and updates'
        });
      }, 5000);
    });
  }
}

module.exports = LiveVoiceCallWithCRMSync;

// Adversarial Failure Vectors:
// 1. Simulate network failure during voice call establishment
// 2. Introduce a delay in CRM data synchronization to mimic server issues
// 3. Corrupt the interaction data before syncing with CRM to test error handling