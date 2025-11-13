import { useState, useEffect } from 'react';
import './MultiTransfer.css';
import { 
  connectWallet, 
  multiTransfer as executeMultiTransfer,
  getMaxBatchSize,
  getProvider,
  getPlanckTokenInfo,
  getChainId,
  getNetworkName,
  isCorrectNetwork,
  switchToBSC,
  checkDistributorAllowance,
  manuallyApproveContract,
  REQUIRED_CHAIN_ID,
  REQUIRED_CHAIN_NAME
} from '../lib/payment';

interface Recipient {
  id: string;
  address: string;
  amount: string;
}

interface TokenInfo {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  balance: string;
  balanceFormatted: string;
}

function MultiTransfer() {
  const [recipients, setRecipients] = useState<Recipient[]>([
    { id: '1', address: '', amount: '' }
  ]);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [maxBatchSize, setMaxBatchSize] = useState<number | null>(null);
  const [loadingMessage, setLoadingMessage] = useState<string>('');
  
  // PLANCK token
  const [planckToken, setPlanckToken] = useState<TokenInfo | null>(null);
  const [isLoadingToken, setIsLoadingToken] = useState(false);
  const [currentAllowance, setCurrentAllowance] = useState<string>('0');
  const [isCheckingAllowance, setIsCheckingAllowance] = useState(false);
  
  // Network status
  const [currentChainId, setCurrentChainId] = useState<number | null>(null);
  const [isWrongNetwork, setIsWrongNetwork] = useState(false);
  const [isSwitchingNetwork, setIsSwitchingNetwork] = useState(false);

  const addRecipient = () => {
    const newRecipient: Recipient = {
      id: Date.now().toString(),
      address: '',
      amount: ''
    };
    setRecipients([...recipients, newRecipient]);
  };

  const removeRecipient = (id: string) => {
    if (recipients.length > 1) {
      setRecipients(recipients.filter(r => r.id !== id));
    }
  };

  const updateRecipient = (id: string, field: 'address' | 'amount', value: string) => {
    setRecipients(recipients.map(r => 
      r.id === id ? { ...r, [field]: value } : r
    ));
  };

  // Check wallet connection on mount
  useEffect(() => {
    checkWalletConnection();
    loadMaxBatchSize();
    setupNetworkListener();
  }, []);

  // Check network when wallet is connected
  useEffect(() => {
    if (walletAddress) {
      checkNetwork();
    }
  }, [walletAddress]);

  // Load PLANCK token when wallet is connected and on correct network
  useEffect(() => {
    if (walletAddress && !isWrongNetwork) {
      loadPlanckToken();
    }
  }, [walletAddress, isWrongNetwork]);

  const checkWalletConnection = async () => {
    try {
      const provider = getProvider();
      if (provider) {
        const accounts = await provider.send('eth_accounts', []);
        if (accounts.length > 0) {
          setWalletAddress(accounts[0]);
          await checkNetwork();
        }
      }
    } catch (error) {
      console.error('Error checking wallet connection:', error);
    }
  };

  const checkNetwork = async () => {
    try {
      const chainId = await getChainId();
      setCurrentChainId(chainId);
      const correctNetwork = await isCorrectNetwork();
      setIsWrongNetwork(!correctNetwork);
      
      if (!correctNetwork) {
        console.warn(`Wrong network detected. Expected ${REQUIRED_CHAIN_NAME} (${REQUIRED_CHAIN_ID}), got ${getNetworkName(chainId)} (${chainId})`);
      }
    } catch (error) {
      console.error('Error checking network:', error);
    }
  };

  const setupNetworkListener = () => {
    if (window.ethereum) {
      // Listen for network changes
      window.ethereum.on('chainChanged', (chainIdHex: string) => {
        const chainId = parseInt(chainIdHex, 16);
        setCurrentChainId(chainId);
        setIsWrongNetwork(chainId !== REQUIRED_CHAIN_ID);
        // Reload the page on network change (recommended by MetaMask)
        window.location.reload();
      });

      // Listen for account changes
      window.ethereum.on('accountsChanged', (accounts: string[]) => {
        if (accounts.length === 0) {
          setWalletAddress(null);
          setPlanckToken(null);
        } else {
          setWalletAddress(accounts[0]);
        }
      });
    }
  };

  const handleSwitchNetwork = async () => {
    try {
      setIsSwitchingNetwork(true);
      await switchToBSC();
      await checkNetwork();
    } catch (error: any) {
      alert(error.message || 'Failed to switch network');
    } finally {
      setIsSwitchingNetwork(false);
    }
  };

  const loadMaxBatchSize = async () => {
    try {
      const maxSize = await getMaxBatchSize();
      setMaxBatchSize(maxSize);
    } catch (error) {
      console.error('Error loading max batch size:', error);
    }
  };

  const handleConnectWallet = async () => {
    try {
      setIsLoading(true);
      const address = await connectWallet();
      setWalletAddress(address);
      await checkNetwork();
    } catch (error: any) {
      alert(error.message || 'Failed to connect wallet');
    } finally {
      setIsLoading(false);
    }
  };

  const loadPlanckToken = async () => {
    if (!walletAddress) return;

    try {
      setIsLoadingToken(true);
      const tokenInfo = await getPlanckTokenInfo(walletAddress);
      
      if (tokenInfo) {
        setPlanckToken(tokenInfo);
        // Also load allowance
        await checkAllowance();
      } else {
        alert('Could not load PLANCK token information. Please ensure the token address is configured.');
      }
    } catch (error) {
      console.error('Error loading PLANCK token:', error);
    } finally {
      setIsLoadingToken(false);
    }
  };

  const checkAllowance = async () => {
    if (!walletAddress) return;

    try {
      setIsCheckingAllowance(true);
      const allowance = await checkDistributorAllowance(walletAddress);
      setCurrentAllowance(allowance);
      console.log('Current allowance:', allowance);
    } catch (error) {
      console.error('Error checking allowance:', error);
    } finally {
      setIsCheckingAllowance(false);
    }
  };

  const handleManualApprove = async () => {
    try {
      setIsLoading(true);
      setLoadingMessage('Requesting token approval... Please confirm in your wallet.');
      
      const result = await manuallyApproveContract();
      
      if (result.success) {
        alert(`✅ Approval successful!\n\nTransaction Hash:\n${result.transactionHash}\n\nThe contract now has permission to spend your PLANCK tokens.`);
        await checkAllowance();
      } else {
        alert(`❌ Approval failed:\n${result.error}`);
      }
    } catch (error: any) {
      alert(`❌ Approval failed:\n${error.message || 'Unknown error'}`);
    } finally {
      setIsLoading(false);
      setLoadingMessage('');
    }
  };

  const calculateTotal = () => {
    return recipients.reduce((sum, recipient) => {
      const amount = parseFloat(recipient.amount) || 0;
      return sum + amount;
    }, 0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!walletAddress) {
      alert('Please connect your wallet first');
      return;
    }

    if (!isValid()) {
      alert('Please fill in all fields with valid values');
      return;
    }

    if (maxBatchSize && recipients.length > maxBatchSize) {
      alert(`Maximum batch size is ${maxBatchSize}. Please reduce the number of recipients.`);
      return;
    }

    setIsLoading(true);

    if (!planckToken) {
      alert('PLANCK token not loaded');
      setIsLoading(false);
      return;
    }

    try {
      const addresses = recipients.map(r => r.address);
      const amounts = recipients.map(r => r.amount);

      console.log('=== Starting Multi-Transfer Process ===');
      
      setLoadingMessage('Checking your token balance...');
      await new Promise(resolve => setTimeout(resolve, 500));
      
      setLoadingMessage('Checking token approval... You may need to approve the contract.');
      
      const result = await executeMultiTransfer(addresses, amounts, planckToken.decimals);

      if (result.success) {
        setLoadingMessage('Transfer completed successfully!');
        alert(`✅ Multi-transfer successful!\n\nTransaction Hash:\n${result.transactionHash}\n\nTransferred ${calculateTotal()} PLANCK to ${recipients.length} recipients`);
        // Reload token balance
        await loadPlanckToken();
        // Optionally reset form
        // setRecipients([{ id: '1', address: '', amount: '' }]);
      } else {
        alert(`❌ Transfer failed:\n${result.error}`);
      }
    } catch (error: any) {
      console.error('Submit error:', error);
      alert(`❌ Transfer failed:\n${error.message || 'Unknown error'}`);
    } finally {
      setIsLoading(false);
      setLoadingMessage('');
    }
  };

  const isValid = () => {
    return recipients.every(r => r.address.trim() !== '' && r.amount.trim() !== '' && parseFloat(r.amount) > 0);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const lines = text.split('\n').filter(line => line.trim() !== '');
        
        if (lines.length === 0) {
          alert('File is empty');
          return;
        }

        // Parse header to find column indices
        const header = lines[0].toLowerCase().split(',').map(h => h.trim());
        const addressIndex = header.findIndex(h => h.includes('address') || h === 'addr' || h === 'to');
        const amountIndex = header.findIndex(h => h.includes('amount') || h === 'value' || h === 'quantity');

        if (addressIndex === -1 || amountIndex === -1) {
          alert('CSV must have "address" and "amount" columns');
          return;
        }

        // Parse data rows
        const newRecipients: Recipient[] = [];
        for (let i = 1; i < lines.length; i++) {
          const values = lines[i].split(',').map(v => v.trim());
          if (values.length > Math.max(addressIndex, amountIndex)) {
            const address = values[addressIndex];
            const amount = values[amountIndex];
            if (address && amount) {
              newRecipients.push({
                id: `${Date.now()}-${i}`,
                address,
                amount
              });
            }
          }
        }

        if (newRecipients.length === 0) {
          alert('No valid recipients found in file');
          return;
        }

        setRecipients(newRecipients);
        alert(`Successfully loaded ${newRecipients.length} recipients`);
      } catch (error) {
        alert('Error parsing file. Please ensure it is a valid CSV format.');
        console.error('CSV parsing error:', error);
      }
    };

    reader.readAsText(file);
    // Reset input so the same file can be uploaded again
    event.target.value = '';
  };

  return (
    <div className="multi-transfer-container">
      <div className="transfer-card">
        <header className="transfer-header">
          <h1>Token Multi-Transfer</h1>
          <p className="subtitle">Send PLANCK tokens to multiple addresses in one transaction</p>
          
          {!walletAddress ? (
            <button
              type="button"
              onClick={handleConnectWallet}
              disabled={isLoading}
              className="connect-wallet-btn"
            >
              {isLoading ? 'Connecting...' : 'Connect Wallet'}
            </button>
          ) : (
            <div className="wallet-connection-info">
              <div className="wallet-info">
                <span className="wallet-label">Connected:</span>
                <span className="wallet-address">
                  {walletAddress.slice(0, 6)}...{walletAddress.slice(-4)}
                </span>
              </div>
              <div className={`network-info ${isWrongNetwork ? 'wrong-network' : 'correct-network'}`}>
                <span className="network-label">Network:</span>
                <span className="network-value">
                  {currentChainId ? getNetworkName(currentChainId) : 'Unknown'}
                </span>
              </div>
            </div>
          )}
        </header>

        {isWrongNetwork && walletAddress && (
          <div className="network-warning">
            <div className="warning-content">
              <h3>⚠️ Wrong Network</h3>
              <p>
                This app only works on <strong>{REQUIRED_CHAIN_NAME}</strong>.
                {currentChainId && (
                  <> You are currently on <strong>{getNetworkName(currentChainId)}</strong>.</>
                )}
              </p>
              <button
                type="button"
                onClick={handleSwitchNetwork}
                disabled={isSwitchingNetwork}
                className="switch-network-btn"
              >
                {isSwitchingNetwork ? 'Switching...' : `Switch to ${REQUIRED_CHAIN_NAME}`}
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {isLoadingToken ? (
            <div className="loading-token-section">
              <div className="loading-spinner"></div>
              <p>Loading PLANCK token...</p>
            </div>
          ) : planckToken ? (
            <div className="planck-token-display">
              <div className="token-header">
                <h3>PLANCK Token</h3>
              </div>
              <div className="token-details">
                <div className="token-detail-row">
                  <span className="detail-label">Token Name:</span>
                  <span className="detail-value">{planckToken.name}</span>
                </div>
                <div className="token-detail-row">
                  <span className="detail-label">Your Balance:</span>
                  <span className="detail-value balance-highlight">
                    {parseFloat(planckToken.balanceFormatted).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 6
                    })} PLANCK
                  </span>
                </div>
                <div className="token-detail-row">
                  <span className="detail-label">Decimals:</span>
                  <span className="detail-value">{planckToken.decimals}</span>
                </div>
                <div className="token-detail-row">
                  <span className="detail-label">Contract Allowance:</span>
                  <span className="detail-value">
                    {isCheckingAllowance ? 'Loading...' : (
                      <>
                        {parseFloat(currentAllowance).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 6
                        })} PLANCK
                      </>
                    )}
                  </span>
                </div>
              </div>
              <div className="approval-actions">
                <button
                  type="button"
                  onClick={checkAllowance}
                  disabled={isCheckingAllowance || isLoading}
                  className="check-allowance-btn"
                >
                  {isCheckingAllowance ? 'Checking...' : 'Refresh Allowance'}
                </button>
                <button
                  type="button"
                  onClick={handleManualApprove}
                  disabled={isLoading}
                  className="manual-approve-btn"
                >
                  Approve Contract Manually
                </button>
              </div>
            </div>
          ) : (
            <div className="token-error">
              <p>⚠️ PLANCK token not available. Please ensure the token address is configured.</p>
            </div>
          )}

          <div className="recipients-section">
            <div className="section-header">
              <h2>Recipients</h2>
              <span className="recipient-count">{recipients.length}</span>
            </div>

            <div className="upload-section">
              <label htmlFor="csv-upload" className="upload-btn">
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M10 4V16M10 4L6 8M10 4L14 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  <path d="M4 12V16C4 16.5304 4.21071 17.0391 4.58579 17.4142C4.96086 17.7893 5.46957 18 6 18H14C14.5304 18 15.0391 17.7893 15.4142 17.4142C15.7893 17.0391 16 16.5304 16 16V12" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                </svg>
                Upload CSV File
              </label>
              <input
                id="csv-upload"
                type="file"
                accept=".csv,.txt"
                onChange={handleFileUpload}
                className="file-input"
              />
              <span className="upload-hint">CSV format: address, amount</span>
            </div>

            <div className="recipients-list">
              {recipients.map((recipient, index) => (
                <div key={recipient.id} className="recipient-item">
                  <div className="recipient-number">{index + 1}</div>
                  
                  <div className="recipient-fields">
                    <div className="field-group">
                      <label htmlFor={`address-${recipient.id}`}>Wallet Address</label>
                      <input
                        id={`address-${recipient.id}`}
                        type="text"
                        value={recipient.address}
                        onChange={(e) => updateRecipient(recipient.id, 'address', e.target.value)}
                        placeholder="0x..."
                        className="input-field address-input"
                      />
                    </div>

                    <div className="field-group amount-group">
                      <label htmlFor={`amount-${recipient.id}`}>Amount</label>
                      <input
                        id={`amount-${recipient.id}`}
                        type="number"
                        step="any"
                        min="0"
                        value={recipient.amount}
                        onChange={(e) => updateRecipient(recipient.id, 'amount', e.target.value)}
                        placeholder="0.00"
                        className="input-field amount-input"
                      />
                    </div>
                  </div>

                  {recipients.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRecipient(recipient.id)}
                      className="remove-btn"
                      aria-label="Remove recipient"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addRecipient}
              className="add-recipient-btn"
            >
              + Add Recipient
            </button>
          </div>

          <div className="summary-section">
            <div className="summary-row">
              <span className="summary-label">Total Recipients</span>
              <span className="summary-value">{recipients.length}</span>
            </div>
            <div className="summary-row total-amount">
              <span className="summary-label">Total Amount</span>
              <span className="summary-value">
                {calculateTotal().toFixed(4)} PLANCK
              </span>
            </div>
          </div>

          <button
            type="submit"
            className="submit-btn"
            disabled={!isValid() || !walletAddress || !planckToken || isLoading || isWrongNetwork}
          >
            {isLoading ? 'Processing Transaction...' : 'Execute Multi-Transfer'}
          </button>
          
          {isLoading && (
            <div className="loading-status">
              <div className="loading-spinner"></div>
              <p className="loading-text">
                {loadingMessage || 'Processing...'}<br/>
                <small>
                  {loadingMessage.includes('approval') ? 
                    '⚠️ If you see an approval request in your wallet, please approve it first.' :
                    'Please confirm the transaction in your wallet.'
                  }
                </small>
              </p>
            </div>
          )}
          
          {maxBatchSize && (
            <p className="batch-info">
              Maximum batch size: {maxBatchSize} recipients
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

export default MultiTransfer;

