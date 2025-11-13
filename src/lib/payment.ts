

import { ethers } from 'ethers';
import CONTRACT_ABI from './ABI/abi.json';

// Contract configuration
const CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS || '';
const PLANCK_TOKEN_ADDRESS = import.meta.env.VITE_PLANCK_TOKEN_ADDRESS || '';

// Log configuration on load
console.log('=== Contract Configuration ===');
console.log('Contract Address:', CONTRACT_ADDRESS || '❌ NOT SET');
console.log('PLANCK Token Address:', PLANCK_TOKEN_ADDRESS || '❌ NOT SET');

// Network configuration - BSC Mainnet
export const REQUIRED_CHAIN_ID = 56; // BSC Mainnet
export const REQUIRED_CHAIN_NAME = 'BSC Mainnet';

export const BSC_NETWORK_CONFIG = {
  chainId: '0x38', // 56 in hex
  chainName: 'BNB Smart Chain',
  nativeCurrency: {
    name: 'BNB',
    symbol: 'BNB',
    decimals: 18,
  },
  rpcUrls: ['https://bsc-dataseed.binance.org/'],
  blockExplorerUrls: ['https://bscscan.com/'],
};

// Types
export interface TransferResult {
  success: boolean;
  transactionHash?: string;
  error?: string;
}

/**
 * Get the Ethereum provider from the browser
 */
export function getProvider(): ethers.BrowserProvider | null {
  if (typeof window !== 'undefined' && window.ethereum) {
    return new ethers.BrowserProvider(window.ethereum);
  }
  return null;
}

/**
 * Request wallet connection
 */
export async function connectWallet(): Promise<string | null> {
  try {
    const provider = getProvider();
    if (!provider) {
      throw new Error('No Ethereum provider found. Please install MetaMask.');
    }

    const accounts = await provider.send('eth_requestAccounts', []);
    return accounts[0] || null;
  } catch (error) {
    console.error('Error connecting wallet:', error);
    throw error;
  }
}

/**
 * Get the contract instance
 */
export async function getContract(withSigner = true): Promise<ethers.Contract> {
  const provider = getProvider();
  if (!provider) {
    throw new Error('No Ethereum provider found');
  }

  if (!CONTRACT_ADDRESS) {
    throw new Error('Contract address not configured');
  }

  if (withSigner) {
    const signer = await provider.getSigner();
    return new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
  }

  return new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
}

/**
 * Parse token amount to contract units (considering decimals)
 * @param amount - Amount in human readable format (e.g., "100.5")
 * @param decimals - Token decimals (default 18)
 */
export function parseTokenAmount(amount: string, decimals = 18): bigint {
  return ethers.parseUnits(amount, decimals);
}

/**
 * Format token amount from contract units to human readable
 * @param amount - Amount in contract units
 * @param decimals - Token decimals (default 18)
 */
export function formatTokenAmount(amount: bigint, decimals = 18): string {
  return ethers.formatUnits(amount, decimals);
}

/**
 * Decode custom contract error
 */
function decodeContractError(error: any): string {
  // Custom error signatures (keccak256 of error name)
  const errorSignatures: Record<string, string> = {
    '0xf4d678b8': 'InsufficientBalance',
    '0xb93c3769': 'EmptyArray',
    '0xff633a38': 'LengthMismatch',
    '0xd92e233d': 'ZeroAddress',
    '0x1f2a2005': 'ZeroAmount',
    '0x574b0f6e': 'BatchSizeExceeded',
  };

  // Check if error data contains a known custom error
  if (error.data) {
    const errorSelector = error.data.slice(0, 10); // First 4 bytes (8 hex chars + '0x')
    if (errorSignatures[errorSelector]) {
      return errorSignatures[errorSelector];
    }
  }

  return 'Unknown error';
}

/**
 * Multi-transfer tokens to multiple recipients
 * @param recipients - Array of recipient addresses
 * @param amounts - Array of amounts (in human readable format, e.g., ["100.5", "250"])
 * @param decimals - Token decimals (default 18)
 * 
 * Note: The contract's multiTransfer function requires:
 * - address[] recipients
 * - uint256[] amounts (in wei/token units)
 * - uint256 totalAmount (in wei/token units)
 */
export async function multiTransfer(
  recipients: string[],
  amounts: string[],
  decimals = 18
): Promise<TransferResult> {
  try {
    // Validation
    if (!recipients || recipients.length === 0) {
      throw new Error('Recipients array is empty');
    }

    if (!amounts || amounts.length === 0) {
      throw new Error('Amounts array is empty');
    }

    if (recipients.length !== amounts.length) {
      throw new Error('Recipients and amounts arrays must have the same length');
    }

    // Validate addresses
    for (const recipient of recipients) {
      if (!ethers.isAddress(recipient)) {
        throw new Error(`Invalid address: ${recipient}`);
      }
    }

    // Parse amounts to contract units
    const parsedAmounts = amounts.map((amount) => {
      const parsed = parseTokenAmount(amount, decimals);
      if (parsed <= 0n) {
        throw new Error(`Invalid amount: ${amount}`);
      }
      return parsed;
    });

    // Calculate total amount needed
    const totalAmount = parsedAmounts.reduce((sum, amount) => sum + amount, 0n);
    const totalAmountFormatted = formatTokenAmount(totalAmount, decimals);

    // Get contract instance
    const contract = await getContract(true);

    // Check max batch size
    const maxBatchSize = await contract.MAX_BATCH_SIZE();
    if (BigInt(recipients.length) > maxBatchSize) {
      throw new Error(
        `Batch size ${recipients.length} exceeds maximum allowed ${maxBatchSize.toString()}`
      );
    }

    // Verify contract address is set
    if (!CONTRACT_ADDRESS) {
      throw new Error('⚠️ CONTRACT_ADDRESS not configured! Please set VITE_CONTRACT_ADDRESS in your .env file');
    }

    // Get token address and user address
    const tokenAddress = await contract.token();
    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }
    const signer = await provider.getSigner();
    const userAddress = await signer.getAddress();

    console.log('=== Configuration Verification ===');
    console.log('Distributor Contract:', CONTRACT_ADDRESS);
    console.log('Token Address:', tokenAddress);
    console.log('Your Address:', userAddress);

    // Check user's token balance
    console.log('=== Step 2: Checking token balance ===');
    const userBalance = await getTokenBalance(tokenAddress, userAddress, decimals);
    const userBalanceBigInt = parseTokenAmount(userBalance, decimals);
    
    console.log('Token address:', tokenAddress);
    console.log('User address:', userAddress);
    console.log('User balance:', userBalance);
    console.log('Total required:', totalAmountFormatted);

    if (userBalanceBigInt < totalAmount) {
      throw new Error(
        `Insufficient balance. You have ${userBalance} tokens but need ${totalAmountFormatted} tokens for this transfer.`
      );
    }
    console.log('✓ Balance check passed');

    // Check and ensure token allowance
    console.log('=== Step 3: Checking token allowance ===');
    const allowanceResult = await ensureTokenAllowance(
      tokenAddress,
      userAddress,
      CONTRACT_ADDRESS,
      totalAmountFormatted,
      decimals
    );

    if (!allowanceResult.success) {
      throw new Error(allowanceResult.error || 'Failed to approve tokens');
    }

    if (allowanceResult.needsApproval) {
      console.log('✓ Token approval completed. Transaction hash:', allowanceResult.transactionHash);
      // Give a small delay to ensure blockchain state is updated
      await new Promise(resolve => setTimeout(resolve, 3000));
    }

    // FINAL VERIFICATION: Double-check allowance before transfer
    console.log('=== Final Allowance Verification ===');
    const erc20Abi = ['function allowance(address owner, address spender) view returns (uint256)'];
    const tokenContract = new ethers.Contract(tokenAddress, erc20Abi, provider);
    const finalAllowance = await tokenContract.allowance(userAddress, CONTRACT_ADDRESS);
    const finalAllowanceFormatted = formatTokenAmount(finalAllowance, decimals);
    
    console.log('Final allowance before transfer:', finalAllowanceFormatted);
    console.log('Required amount:', totalAmountFormatted);

    if (finalAllowance < totalAmount) {
      console.error('❌ CRITICAL: Final allowance check failed!');
      console.error('Current allowance:', finalAllowanceFormatted, `(${finalAllowance.toString()})`);
      console.error('Required amount:', totalAmountFormatted, `(${totalAmount.toString()})`);
      console.error('Token address:', tokenAddress);
      console.error('Your address:', userAddress);
      console.error('Contract address:', CONTRACT_ADDRESS);
      
      throw new Error(
        `❌ Approval failed!\n\nThe contract still doesn't have permission to spend your tokens.\n\nCurrent allowance: ${finalAllowanceFormatted} PLANCK\nRequired: ${totalAmountFormatted} PLANCK\n\nPlease try the following:\n1. Reject this transfer\n2. Click "Execute Multi-Transfer" again\n3. Make sure to APPROVE the first transaction in your wallet\n4. Then confirm the second transaction`
      );
    }
    console.log('✓ Final allowance verification passed');
    console.log('You have sufficient allowance to proceed with the transfer');

    // Execute multi-transfer
    console.log('=== Step 4: Executing multi-transfer ===');
    console.log('Recipients:', recipients);
    console.log('Amounts:', parsedAmounts.map((a) => a.toString()));
    console.log('Total amount:', totalAmount.toString());
    console.log('Contract address:', CONTRACT_ADDRESS);
    console.log('Token address:', tokenAddress);

    // New ABI requires totalAmount as third parameter
    const tx = await contract.multiTransfer(recipients, parsedAmounts, totalAmount);
    console.log('✓ Transaction sent:', tx.hash);

    // Wait for confirmation
    const receipt = await tx.wait();
    console.log('✓ Transaction confirmed!');
    console.log('Block number:', receipt.blockNumber);
    console.log('Gas used:', receipt.gasUsed.toString());

    return {
      success: true,
      transactionHash: receipt.hash,
    };
  } catch (error: any) {
    console.error('Multi-transfer error:', error);

    // Parse error messages
    let errorMessage = 'Transaction failed';
    
    // Check for custom contract errors
    const customError = decodeContractError(error);
    if (customError !== 'Unknown error') {
      switch (customError) {
        case 'InsufficientBalance':
          errorMessage = 'Insufficient token balance in your wallet or the contract does not have enough allowance. Please check your balance and try again.';
          break;
        case 'EmptyArray':
          errorMessage = 'Recipients or amounts array is empty';
          break;
        case 'LengthMismatch':
          errorMessage = 'Recipients and amounts arrays have different lengths';
          break;
        case 'ZeroAddress':
          errorMessage = 'One or more recipient addresses is invalid (zero address)';
          break;
        case 'ZeroAmount':
          errorMessage = 'One or more amounts is zero';
          break;
        case 'BatchSizeExceeded':
          errorMessage = 'Too many recipients in a single batch';
          break;
        default:
          errorMessage = `Contract error: ${customError}`;
      }
    } else if (error.reason) {
      errorMessage = error.reason;
    } else if (error.message) {
      errorMessage = error.message;
    }

    return {
      success: false,
      error: errorMessage,
    };
  }
}

/**
 * Rescue/recover tokens from the contract (owner only)
 * @param recipientAddress - Address to send recovered tokens to
 * @param amount - Amount to recover (in human readable format)
 * @param decimals - Token decimals (default 18)
 */
export async function rescueFunds(
  recipientAddress: string,
  amount: string,
  decimals = 18
): Promise<TransferResult> {
  try {
    // Validation
    if (!ethers.isAddress(recipientAddress)) {
      throw new Error(`Invalid recipient address: ${recipientAddress}`);
    }

    const parsedAmount = parseTokenAmount(amount, decimals);
    if (parsedAmount <= 0n) {
      throw new Error(`Invalid amount: ${amount}`);
    }

    // Get contract instance
    const contract = await getContract(true);

    // Execute rescue
    console.log('Executing rescue funds...', {
      recipient: recipientAddress,
      amount: parsedAmount.toString(),
    });

    const tx = await contract.rescueFunds(recipientAddress, parsedAmount);
    console.log('Transaction sent:', tx.hash);

    // Wait for confirmation
    const receipt = await tx.wait();
    console.log('Transaction confirmed:', receipt);

    return {
      success: true,
      transactionHash: receipt.hash,
    };
  } catch (error: any) {
    console.error('Rescue funds error:', error);

    let errorMessage = 'Transaction failed';
    if (error.reason) {
      errorMessage = error.reason;
    } else if (error.message) {
      errorMessage = error.message;
    }

    return {
      success: false,
      error: errorMessage,
    };
  }
}

/**
 * Get the token address from the contract
 */
export async function getTokenAddress(): Promise<string> {
  try {
    const contract = await getContract(false);
    return await contract.token();
  } catch (error) {
    console.error('Error getting token address:', error);
    throw error;
  }
}

/**
 * Get the maximum batch size allowed by the contract
 */
export async function getMaxBatchSize(): Promise<number> {
  try {
    const contract = await getContract(false);
    const maxSize = await contract.MAX_BATCH_SIZE();
    return Number(maxSize);
  } catch (error) {
    console.error('Error getting max batch size:', error);
    throw error;
  }
}

/**
 * Get the contract owner address
 */
export async function getOwner(): Promise<string> {
  try {
    const contract = await getContract(false);
    return await contract.owner();
  } catch (error) {
    console.error('Error getting owner:', error);
    throw error;
  }
}

/**
 * Get token balance for an address
 * @param tokenAddress - The ERC20 token address
 * @param accountAddress - The account to check balance for
 */
export async function getTokenBalance(
  tokenAddress: string,
  accountAddress: string,
  decimals = 18
): Promise<string> {
  try {
    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }

    // ERC20 ABI for balanceOf
    const erc20Abi = [
      'function balanceOf(address owner) view returns (uint256)',
    ];

    const tokenContract = new ethers.Contract(tokenAddress, erc20Abi, provider);
    const balance = await tokenContract.balanceOf(accountAddress);

    return formatTokenAmount(balance, decimals);
  } catch (error) {
    console.error('Error getting token balance:', error);
    throw error;
  }
}

/**
 * Check current allowance for the distributor contract
 * @param userAddress - The user's wallet address
 * @returns Allowance amount in human-readable format
 */
export async function checkDistributorAllowance(userAddress: string): Promise<string> {
  try {
    if (!CONTRACT_ADDRESS) {
      throw new Error('Contract address not configured');
    }

    const contract = await getContract(false);
    const tokenAddress = await contract.token();
    
    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }

    const erc20Abi = ['function allowance(address owner, address spender) view returns (uint256)', 'function decimals() view returns (uint8)'];
    const tokenContract = new ethers.Contract(tokenAddress, erc20Abi, provider);
    
    const [allowance, decimals] = await Promise.all([
      tokenContract.allowance(userAddress, CONTRACT_ADDRESS),
      tokenContract.decimals()
    ]);

    return formatTokenAmount(allowance, Number(decimals));
  } catch (error) {
    console.error('Error checking allowance:', error);
    throw error;
  }
}

/**
 * Manually approve the distributor contract to spend tokens
 * @param amount - Optional amount to approve. If not provided, approves unlimited (use with caution!)
 * @returns TransferResult indicating success/failure
 */
export async function manuallyApproveContract(amount?: string): Promise<TransferResult> {
  try {
    if (!CONTRACT_ADDRESS) {
      throw new Error('Contract address not configured');
    }

    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }

    const signer = await provider.getSigner();

    const contract = await getContract(false);
    const tokenAddress = await contract.token();

    const erc20Abi = [
      'function approve(address spender, uint256 amount) returns (bool)',
      'function decimals() view returns (uint8)',
    ];
    
    const tokenContract = new ethers.Contract(tokenAddress, erc20Abi, signer);
    const decimals = await tokenContract.decimals();

    // Use specified amount or maximum for unlimited approval
    let approvalAmount: bigint;
    let approvalDescription: string;
    
    if (amount) {
      approvalAmount = parseTokenAmount(amount, Number(decimals));
      approvalDescription = `${amount} tokens`;
      console.log('⚠️ SECURITY: Approving exact amount:', amount);
    } else {
      // WARNING: Infinite approval - kept for backwards compatibility but not recommended
      approvalAmount = ethers.MaxUint256;
      approvalDescription = 'UNLIMITED (⚠️ Security Risk)';
      console.warn('⚠️ WARNING: Approving unlimited tokens. This is a security risk!');
      console.warn('Consider using a specific amount instead.');
    }
    
    console.log('Manually approving contract...');
    console.log('Token:', tokenAddress);
    console.log('Spender:', CONTRACT_ADDRESS);
    console.log('Amount:', approvalDescription);

    const tx = await tokenContract.approve(CONTRACT_ADDRESS, approvalAmount);
    console.log('Approval tx sent:', tx.hash);

    const receipt = await tx.wait(2);
    console.log('Approval confirmed!', receipt.hash);

    return {
      success: true,
      transactionHash: receipt.hash,
    };
  } catch (error: any) {
    console.error('Manual approval error:', error);
    
    let errorMessage = 'Approval failed';
    if (error.code === 'ACTION_REJECTED' || error.code === 4001) {
      errorMessage = 'Approval rejected by user';
    } else if (error.message) {
      errorMessage = error.message;
    }

    return {
      success: false,
      error: errorMessage,
    };
  }
}

/**
 * Check token allowance for the contract
 * @param tokenAddress - The ERC20 token address
 * @param ownerAddress - The token owner address
 * @param spenderAddress - The spender address (contract address)
 * @param decimals - Token decimals (default 18)
 */
export async function getTokenAllowance(
  tokenAddress: string,
  ownerAddress: string,
  spenderAddress: string,
  decimals = 18
): Promise<string> {
  try {
    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }

    const erc20Abi = [
      'function allowance(address owner, address spender) view returns (uint256)',
    ];

    const tokenContract = new ethers.Contract(tokenAddress, erc20Abi, provider);
    const allowance = await tokenContract.allowance(ownerAddress, spenderAddress);

    return formatTokenAmount(allowance, decimals);
  } catch (error) {
    console.error('Error getting token allowance:', error);
    throw error;
  }
}

/**
 * Approve tokens for the contract to spend
 * @param tokenAddress - The ERC20 token address
 * @param spenderAddress - The spender address (contract address)
 * @param amount - Amount to approve (in human readable format)
 * @param decimals - Token decimals (default 18)
 */
export async function approveToken(
  tokenAddress: string,
  spenderAddress: string,
  amount: string,
  decimals = 18
): Promise<TransferResult> {
  try {
    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }

    if (!ethers.isAddress(tokenAddress)) {
      throw new Error('Invalid token address');
    }

    if (!ethers.isAddress(spenderAddress)) {
      throw new Error('Invalid spender address');
    }

    const parsedAmount = parseTokenAmount(amount, decimals);
    if (parsedAmount <= 0n) {
      throw new Error(`Invalid amount: ${amount}`);
    }

    const erc20Abi = [
      'function approve(address spender, uint256 amount) returns (bool)',
    ];

    const signer = await provider.getSigner();
    const tokenContract = new ethers.Contract(tokenAddress, erc20Abi, signer);

    console.log('Approving tokens...', {
      token: tokenAddress,
      spender: spenderAddress,
      amount: parsedAmount.toString(),
    });

    const tx = await tokenContract.approve(spenderAddress, parsedAmount);
    console.log('Approval transaction sent:', tx.hash);

    const receipt = await tx.wait();
    console.log('Approval transaction confirmed:', receipt);

    return {
      success: true,
      transactionHash: receipt.hash,
    };
  } catch (error: any) {
    console.error('Token approval error:', error);

    let errorMessage = 'Approval failed';
    if (error.reason) {
      errorMessage = error.reason;
    } else if (error.message) {
      errorMessage = error.message;
    }

    return {
      success: false,
      error: errorMessage,
    };
  }
}

/**
 * Check and approve token allowance if needed
 * @param tokenAddress - The ERC20 token address
 * @param ownerAddress - The token owner address
 * @param spenderAddress - The spender address (contract address)
 * @param requiredAmount - Required amount (in human readable format)
 * @param decimals - Token decimals (default 18)
 * @returns Whether approval was successful (or not needed)
 */
export async function ensureTokenAllowance(
  tokenAddress: string,
  ownerAddress: string,
  spenderAddress: string,
  requiredAmount: string,
  decimals = 18
): Promise<TransferResult & { needsApproval?: boolean }> {
  try {
    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }

    // Check current allowance
    const erc20Abi = [
      'function allowance(address owner, address spender) view returns (uint256)',
      'function approve(address spender, uint256 amount) returns (bool)',
    ];

    const tokenContract = new ethers.Contract(tokenAddress, erc20Abi, provider);
    const currentAllowance = await tokenContract.allowance(ownerAddress, spenderAddress);
    const requiredAmountBigInt = parseTokenAmount(requiredAmount, decimals);

    console.log('=== Token Allowance Check ===');
    console.log('Token:', tokenAddress);
    console.log('Owner (You):', ownerAddress);
    console.log('Spender (Distributor Contract):', spenderAddress);
    console.log('Current allowance (raw):', currentAllowance.toString());
    console.log('Current allowance (formatted):', formatTokenAmount(currentAllowance, decimals));
    console.log('Required amount:', requiredAmount);
    console.log('Required amount (raw):', requiredAmountBigInt.toString());

    // If allowance is sufficient, no need to approve
    if (currentAllowance >= requiredAmountBigInt) {
      console.log('✓ Sufficient allowance already exists');
      return {
        success: true,
        needsApproval: false,
      };
    }

    // Need to approve
    console.log('⚠ Insufficient allowance, requesting approval...');
    console.log('');
    console.log('🔔 IMPORTANT: A transaction approval popup should appear in your wallet!');
    console.log('   Please approve the transaction to allow the contract to spend your tokens.');
    console.log('');
    
    const signer = await provider.getSigner();
    const tokenContractWithSigner = new ethers.Contract(tokenAddress, erc20Abi, signer);
    
    // Approve only the required amount for better security
    // Users will need to approve each transaction, but it's safer
    console.log('Requesting approval for amount:', requiredAmountBigInt.toString());
    console.log('Approving exact amount needed for this transaction');
    
    let receipt;
    try {
      const tx = await tokenContractWithSigner.approve(spenderAddress, requiredAmountBigInt);
      console.log('✓ Approval transaction sent:', tx.hash);
      console.log('Waiting for blockchain confirmation...');

      // Wait for 2 confirmations to be safe
      receipt = await tx.wait(2);
      console.log('✓ Approval transaction confirmed:', receipt.hash);
      console.log('Block number:', receipt.blockNumber);
      console.log('Status:', receipt.status === 1 ? 'SUCCESS' : 'FAILED');

      if (receipt.status !== 1) {
        throw new Error('Approval transaction failed on-chain');
      }
    } catch (txError: any) {
      console.error('❌ Approval transaction error:', txError);
      if (txError.code === 'ACTION_REJECTED' || txError.code === 4001) {
        throw new Error('You rejected the approval transaction. The multi-transfer cannot proceed without token approval.');
      }
      throw txError;
    }

    // Wait a bit more for the approval to propagate
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Verify the approval was successful by checking allowance again
    const newAllowance = await tokenContract.allowance(ownerAddress, spenderAddress);
    const newAllowanceFormatted = formatTokenAmount(newAllowance, decimals);
    console.log('New allowance after approval:', newAllowanceFormatted);

    if (newAllowance < requiredAmountBigInt) {
      throw new Error(
        `Approval verification failed! Allowance is still ${newAllowanceFormatted} but need ${requiredAmount}. Transaction hash: ${receipt?.hash || 'unknown'}`
      );
    }

    console.log('✓ Approval verified successfully');
    console.log('Approval amount:', newAllowanceFormatted);

    return {
      success: true,
      needsApproval: true,
      transactionHash: receipt.hash,
    };
  } catch (error: any) {
    console.error('❌ Ensure allowance error:', error);

    let errorMessage = 'Token approval failed';
    
    if (error.code === 'ACTION_REJECTED' || error.code === 4001) {
      errorMessage = 'Token approval was rejected. You must approve the contract to spend your tokens before the transfer can proceed.';
    } else if (error.code === 'INSUFFICIENT_FUNDS') {
      errorMessage = 'Insufficient funds for approval transaction gas fee';
    } else if (error.reason) {
      errorMessage = `Approval failed: ${error.reason}`;
    } else if (error.message) {
      errorMessage = error.message;
    }

    return {
      success: false,
      error: errorMessage,
    };
  }
}

/**
 * Get token info (name, symbol, decimals)
 * @param tokenAddress - The ERC20 token address
 */
export async function getTokenInfo(tokenAddress: string): Promise<{
  name: string;
  symbol: string;
  decimals: number;
}> {
  try {
    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }

    const erc20Abi = [
      'function name() view returns (string)',
      'function symbol() view returns (string)',
      'function decimals() view returns (uint8)',
    ];

    const tokenContract = new ethers.Contract(tokenAddress, erc20Abi, provider);
    
    const [name, symbol, decimals] = await Promise.all([
      tokenContract.name(),
      tokenContract.symbol(),
      tokenContract.decimals(),
    ]);

    return { name, symbol, decimals: Number(decimals) };
  } catch (error) {
    console.error('Error getting token info:', error);
    throw error;
  }
}

/**
 * Get PLANCK token balance and info for connected user
 */
export async function getPlanckTokenInfo(
  userAddress: string
): Promise<{
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  balance: string;
  balanceFormatted: string;
} | null> {
  try {
    if (!PLANCK_TOKEN_ADDRESS) {
      throw new Error('PLANCK token address not configured');
    }

    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }

    const erc20Abi = [
      'function name() view returns (string)',
      'function symbol() view returns (string)',
      'function decimals() view returns (uint8)',
      'function balanceOf(address owner) view returns (uint256)',
    ];

    const tokenContract = new ethers.Contract(PLANCK_TOKEN_ADDRESS, erc20Abi, provider);
    
    const [name, symbol, decimals, balance] = await Promise.all([
      tokenContract.name(),
      tokenContract.symbol(),
      tokenContract.decimals(),
      tokenContract.balanceOf(userAddress),
    ]);

    return {
      address: PLANCK_TOKEN_ADDRESS,
      symbol,
      name,
      decimals: Number(decimals),
      balance: balance.toString(),
      balanceFormatted: formatTokenAmount(balance, Number(decimals)),
    };
  } catch (error) {
    console.error('Error getting PLANCK token info:', error);
    return null;
  }
}

/**
 * Common ERC20 tokens on various networks
 * You can expand this list or fetch from a token list service
 */
export const COMMON_TOKENS: Record<number, Array<{ address: string; symbol: string; name: string; decimals: number }>> = {
  // Ethereum Mainnet
  1: [
    { address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', symbol: 'USDT', name: 'Tether USD', decimals: 6 },
    { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', name: 'USD Coin', decimals: 6 },
    { address: '0x6B175474E89094C44Da98b954EedeAC495271d0F', symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
    { address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', symbol: 'WBTC', name: 'Wrapped BTC', decimals: 8 },
    { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
  ],
  // Polygon
  137: [
    { address: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', symbol: 'USDT', name: 'Tether USD', decimals: 6 },
    { address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174', symbol: 'USDC', name: 'USD Coin', decimals: 6 },
    { address: '0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063', symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
    { address: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270', symbol: 'WMATIC', name: 'Wrapped Matic', decimals: 18 },
  ],
  // BSC
  56: [
    { address: '0x55d398326f99059fF775485246999027B3197955', symbol: 'USDT', name: 'Tether USD', decimals: 18 },
    { address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', symbol: 'USDC', name: 'USD Coin', decimals: 18 },
    { address: '0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56', symbol: 'BUSD', name: 'BUSD Token', decimals: 18 },
    { address: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', symbol: 'WBNB', name: 'Wrapped BNB', decimals: 18 },
  ],
  // Arbitrum
  42161: [
    { address: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', symbol: 'USDT', name: 'Tether USD', decimals: 6 },
    { address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', symbol: 'USDC', name: 'USD Coin', decimals: 6 },
    { address: '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1', symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
    { address: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
  ],
  // Add more networks as needed
};

/**
 * Get current network chain ID
 */
export async function getChainId(): Promise<number> {
  try {
    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }

    const network = await provider.getNetwork();
    return Number(network.chainId);
  } catch (error) {
    console.error('Error getting chain ID:', error);
    throw error;
  }
}

/**
 * Check if connected to the correct network (BSC Mainnet)
 */
export async function isCorrectNetwork(): Promise<boolean> {
  try {
    const chainId = await getChainId();
    return chainId === REQUIRED_CHAIN_ID;
  } catch (error) {
    console.error('Error checking network:', error);
    return false;
  }
}

/**
 * Switch to BSC Mainnet
 */
export async function switchToBSC(): Promise<boolean> {
  try {
    if (!window.ethereum) {
      throw new Error('No Ethereum provider found');
    }

    try {
      // Try to switch to BSC
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: BSC_NETWORK_CONFIG.chainId }],
      });
      return true;
    } catch (switchError: any) {
      // This error code indicates that the chain has not been added to MetaMask
      if (switchError.code === 4902) {
        try {
          // Add BSC network
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [BSC_NETWORK_CONFIG],
          });
          return true;
        } catch (addError) {
          console.error('Error adding BSC network:', addError);
          throw new Error('Failed to add BSC network to wallet');
        }
      } else {
        throw switchError;
      }
    }
  } catch (error: any) {
    console.error('Error switching to BSC:', error);
    throw error;
  }
}

/**
 * Get network name by chain ID
 */
export function getNetworkName(chainId: number): string {
  const networks: Record<number, string> = {
    1: 'Ethereum Mainnet',
    56: 'BSC Mainnet',
    137: 'Polygon',
    42161: 'Arbitrum',
    5: 'Goerli Testnet',
    97: 'BSC Testnet',
  };
  return networks[chainId] || `Unknown Network (${chainId})`;
}

/**
 * Get all tokens with non-zero balance for a given address
 * @param userAddress - The wallet address to check
 */
export async function getUserTokenBalances(
  userAddress: string
): Promise<Array<{
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  balance: string;
  balanceFormatted: string;
}>> {
  try {
    const chainId = await getChainId();
    const tokenList = COMMON_TOKENS[chainId] || [];

    if (tokenList.length === 0) {
      console.warn(`No token list available for chain ID ${chainId}`);
      return [];
    }

    const provider = getProvider();
    if (!provider) {
      throw new Error('No provider found');
    }

    const erc20Abi = ['function balanceOf(address owner) view returns (uint256)'];

    // Fetch balances for all tokens
    const balancePromises = tokenList.map(async (token) => {
      try {
        const tokenContract = new ethers.Contract(token.address, erc20Abi, provider);
        const balance = await tokenContract.balanceOf(userAddress);
        
        return {
          ...token,
          balance: balance.toString(),
          balanceFormatted: formatTokenAmount(balance, token.decimals),
        };
      } catch (error) {
        console.error(`Error fetching balance for ${token.symbol}:`, error);
        return null;
      }
    });

    const balances = await Promise.all(balancePromises);

    // Filter out null results and tokens with zero balance
    return balances.filter(
      (token): token is NonNullable<typeof token> => 
        token !== null && BigInt(token.balance) > 0n
    );
  } catch (error) {
    console.error('Error getting user token balances:', error);
    return [];
  }
}

/**
 * Add a custom token to check (useful for tokens not in the common list)
 * @param tokenAddress - The ERC20 token address
 * @param userAddress - The wallet address to check balance
 */
export async function getCustomTokenBalance(
  tokenAddress: string,
  userAddress: string
): Promise<{
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  balance: string;
  balanceFormatted: string;
} | null> {
  try {
    if (!ethers.isAddress(tokenAddress)) {
      throw new Error('Invalid token address');
    }

    const tokenInfo = await getTokenInfo(tokenAddress);
    const balance = await getTokenBalance(tokenAddress, userAddress, tokenInfo.decimals);

    return {
      address: tokenAddress,
      symbol: tokenInfo.symbol,
      name: tokenInfo.name,
      decimals: tokenInfo.decimals,
      balance: ethers.parseUnits(balance, tokenInfo.decimals).toString(),
      balanceFormatted: balance,
    };
  } catch (error) {
    console.error('Error getting custom token balance:', error);
    return null;
  }
}

// Global type augmentation for window.ethereum
declare global {
  interface Window {
    ethereum?: any;
  }
}